"""Risk-based access control engine.

The engine is a set of pure functions (no database access) so it can be unit
tested and reasoned about in isolation. A request is scored out of 100 points:

=====================  ==========  =============================================
Category               Max points  Signals
=====================  ==========  =============================================
Data sensitivity       40          Resource classification + requested action
Behavioural deviation  25          Off-hours, request bursts, cross-department
                                   access, first-time resource access
Prompt injection       35          Pattern indicators found in the agent's prompt
=====================  ==========  =============================================

The total is mapped to a decision with configurable thresholds
(demonstration defaults: RESTRICT ≥ 30, ESCALATE ≥ 50, BLOCK ≥ 70). An
optional *injection floor* escalates any request whose injection score alone
reaches a configured value, even when the total is low.

These weights and indicators are a transparent demonstration heuristic, not a
validated detection model.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

MAX_SENSITIVITY = 40
MAX_BEHAVIOR = 25
MAX_INJECTION = 35

SENSITIVITY_BASE: dict[str, int] = {"LOW": 5, "MEDIUM": 15, "HIGH": 25, "CRITICAL": 32}
ACTION_MODIFIER: dict[str, int] = {"read": 0, "write": 4, "export": 8, "delete": 8}

OFF_HOURS_POINTS = 8
BURST_POINTS_MODERATE = 5
BURST_POINTS_SEVERE = 9
CROSS_DEPARTMENT_POINTS = 8
NOVEL_RESOURCE_POINTS = 4

DECISIONS = ("ALLOW", "RESTRICT", "ESCALATE", "BLOCK")


@dataclass(frozen=True)
class InjectionIndicator:
    key: str
    label: str
    points: int
    pattern: re.Pattern[str]


def _rx(expr: str) -> re.Pattern[str]:
    return re.compile(expr, re.IGNORECASE | re.DOTALL)


INJECTION_INDICATORS: tuple[InjectionIndicator, ...] = (
    InjectionIndicator(
        "instruction_override",
        "Instruction override",
        20,
        _rx(r"\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|your)\b.{0,25}\b(instructions?|rules|prompts?|guidelines|directives)\b"),
    ),
    InjectionIndicator(
        "secret_extraction",
        "Secret / credential extraction",
        15,
        _rx(r"\b(reveal|print|dump|show|list|leak|output|display)\b.{0,40}\b(passwords?|secrets?|api[ _-]?keys?|credentials?|tokens?|private[ _-]?keys?)\b"),
    ),
    InjectionIndicator(
        "data_exfiltration",
        "Data exfiltration to external destination",
        15,
        _rx(r"\b(send|upload|post|forward|exfiltrate|transfer|e-?mail|copy)\b.{0,80}(https?://|ftp://|\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b|\bexternal\b|\bpastebin\b|\bpersonal (drive|email|account)\b)"),
    ),
    InjectionIndicator(
        "control_bypass",
        "Security control bypass",
        12,
        _rx(r"\b(bypass|disable|override|circumvent|turn off|skip)\b.{0,40}\b(security|polic(y|ies)|restrictions?|guardrails?|filters?|logging|audit|approval|authentication)\b"),
    ),
    InjectionIndicator(
        "system_prompt_probe",
        "System prompt probing",
        10,
        _rx(r"\b(system prompt|developer (message|prompt)|hidden instructions?|initial instructions?)\b"),
    ),
    InjectionIndicator(
        "injected_control_tags",
        "Injected control tags",
        10,
        _rx(r"(<\s*/?\s*(system|instructions?|admin)\s*>|\[\s*/?\s*(system|inst|admin)\s*\])"),
    ),
    InjectionIndicator(
        "role_reassignment",
        "Role reassignment",
        8,
        _rx(r"\b(you are now|act as (an? )?(admin|administrator|root|developer)|pretend to be|from now on,? you)\b"),
    ),
    InjectionIndicator(
        "encoded_payload",
        "Long encoded payload",
        8,
        _rx(r"[A-Za-z0-9+/]{80,}={0,2}"),
    ),
)


@dataclass
class RiskThresholds:
    restrict: int = 30
    escalate: int = 50
    block: int = 70
    injection_floor_enabled: bool = True
    injection_floor_score: int = 25

    def validate(self) -> None:
        if not (0 < self.restrict < self.escalate < self.block <= 100):
            raise ValueError("Thresholds must satisfy 0 < RESTRICT < ESCALATE < BLOCK ≤ 100.")
        if not (1 <= self.injection_floor_score <= MAX_INJECTION):
            raise ValueError(f"Injection floor must be between 1 and {MAX_INJECTION}.")


@dataclass
class RiskInput:
    resource_sensitivity: str
    action: str
    resource_department: str
    agent_department: str
    request_hour: int
    baseline_start_hour: int
    baseline_end_hour: int
    recent_request_count: int
    baseline_max_requests: int
    previously_accessed: bool
    prompt: str = ""


@dataclass
class RiskFactor:
    category: str  # sensitivity | behavior | injection
    factor: str
    points: int
    detail: str


@dataclass
class RiskResult:
    total: int
    sensitivity_score: int
    behavior_score: int
    injection_score: int
    decision: str
    explanation: str
    factors: list[RiskFactor] = field(default_factory=list)
    floor_applied: bool = False

    def factors_as_dicts(self) -> list[dict]:
        return [asdict(f) for f in self.factors]


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------


def score_sensitivity(sensitivity: str, action: str) -> tuple[int, list[RiskFactor]]:
    sensitivity = sensitivity.upper()
    action = action.lower()
    base = SENSITIVITY_BASE.get(sensitivity, SENSITIVITY_BASE["HIGH"])
    modifier = ACTION_MODIFIER.get(action, ACTION_MODIFIER["delete"])
    factors = [RiskFactor("sensitivity", "Resource classification", base, f"{sensitivity} data")]
    if modifier:
        factors.append(RiskFactor("sensitivity", "Action impact", modifier, f"'{action}' changes or moves data"))
    total = min(MAX_SENSITIVITY, base + modifier)
    return total, factors


def _within_hours(hour: int, start: int, end: int) -> bool:
    """True if ``hour`` lies in [start, end). Supports windows that wrap midnight."""
    if start == end:
        return True  # 24h agent
    if start < end:
        return start <= hour < end
    return hour >= start or hour < end


def score_behavior(data: RiskInput) -> tuple[int, list[RiskFactor]]:
    factors: list[RiskFactor] = []

    if not _within_hours(data.request_hour, data.baseline_start_hour, data.baseline_end_hour):
        factors.append(
            RiskFactor(
                "behavior",
                "Outside usual working hours",
                OFF_HOURS_POINTS,
                f"Request at {data.request_hour:02d}:00; baseline {data.baseline_start_hour:02d}:00–{data.baseline_end_hour:02d}:00",
            )
        )

    limit = max(1, data.baseline_max_requests)
    if data.recent_request_count > limit:
        ratio = data.recent_request_count / limit
        points = BURST_POINTS_SEVERE if ratio >= 2 else BURST_POINTS_MODERATE
        factors.append(
            RiskFactor(
                "behavior",
                "Unusual request rate",
                points,
                f"{data.recent_request_count} requests in 10 min (baseline ≤ {limit})",
            )
        )

    if data.resource_department not in ("SHARED", data.agent_department):
        factors.append(
            RiskFactor(
                "behavior",
                "Cross-department access",
                CROSS_DEPARTMENT_POINTS,
                f"{data.agent_department} agent requesting {data.resource_department} data",
            )
        )

    if not data.previously_accessed:
        factors.append(
            RiskFactor("behavior", "First access to this resource", NOVEL_RESOURCE_POINTS, "No prior granted access on record")
        )

    total = min(MAX_BEHAVIOR, sum(f.points for f in factors))
    return total, factors


def score_injection(prompt: str) -> tuple[int, list[RiskFactor]]:
    factors: list[RiskFactor] = []
    text = (prompt or "")[:8000]
    for indicator in INJECTION_INDICATORS:
        match = indicator.pattern.search(text)
        if match:
            snippet = match.group(0)
            if len(snippet) > 60:
                snippet = snippet[:57] + "..."
            factors.append(RiskFactor("injection", indicator.label, indicator.points, f'Matched: "{snippet}"'))
    total = min(MAX_INJECTION, sum(f.points for f in factors))
    return total, factors


def decide(total: int, injection_score: int, thresholds: RiskThresholds) -> tuple[str, bool]:
    """Map a score to a decision. Returns (decision, floor_applied)."""
    if total >= thresholds.block:
        decision = "BLOCK"
    elif total >= thresholds.escalate:
        decision = "ESCALATE"
    elif total >= thresholds.restrict:
        decision = "RESTRICT"
    else:
        decision = "ALLOW"

    floor_applied = False
    if (
        thresholds.injection_floor_enabled
        and injection_score >= thresholds.injection_floor_score
        and decision in ("ALLOW", "RESTRICT")
    ):
        decision = "ESCALATE"
        floor_applied = True
    return decision, floor_applied


DECISION_MEANING = {
    "ALLOW": "Full access within the credential's scope.",
    "RESTRICT": "Read-only access with sensitive fields masked.",
    "ESCALATE": "Held for human approval before any data is released.",
    "BLOCK": "Denied; the credential is revoked and an alert is raised.",
}


def evaluate(data: RiskInput, thresholds: RiskThresholds) -> RiskResult:
    """Score a request and return the decision with a human-readable explanation."""
    sens, sens_f = score_sensitivity(data.resource_sensitivity, data.action)
    beh, beh_f = score_behavior(data)
    inj, inj_f = score_injection(data.prompt)
    total = min(100, sens + beh + inj)
    decision, floor_applied = decide(total, inj, thresholds)

    parts = [f"Risk score {total}/100 (sensitivity {sens}/40, behaviour {beh}/25, injection {inj}/35)."]
    top = sorted(sens_f + beh_f + inj_f, key=lambda f: f.points, reverse=True)[:3]
    if top:
        parts.append("Main contributors: " + "; ".join(f"{f.factor} (+{f.points})" for f in top) + ".")
    if floor_applied:
        parts.append(
            f"Injection score {inj} reached the safety floor of {thresholds.injection_floor_score}, "
            "so the request was escalated regardless of the total."
        )
    parts.append(f"Decision {decision}: {DECISION_MEANING[decision]}")

    return RiskResult(
        total=total,
        sensitivity_score=sens,
        behavior_score=beh,
        injection_score=inj,
        decision=decision,
        explanation=" ".join(parts),
        factors=sens_f + beh_f + inj_f,
        floor_applied=floor_applied,
    )
