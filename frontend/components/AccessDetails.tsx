"use client";

// Shared visualisations of an access request: auth checks, risk breakdown, detail view.

import { CircleCheck, CircleX } from "lucide-react";

import { Badge, DecisionBadge, RiskScore, SimulatedBadge, cx } from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/format";
import type { AccessRequest, AuthCheck, RiskFactor } from "@/types";

export function AuthChecks({ checks }: { checks: AuthCheck[] }) {
  return (
    <ol className="space-y-2">
      {checks.map((c, i) => (
        <li key={`${c.check}-${i}`} className="flex items-start gap-2.5">
          {c.passed ? (
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          )}
          <div>
            <p className={cx("text-sm font-medium", c.passed ? "text-slate-800" : "text-red-700")}>{titleCase(c.check)}</p>
            <p className="text-xs text-slate-500">{c.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

const CATEGORY = {
  sensitivity: { label: "Data sensitivity", max: 40, color: "bg-blue-500" },
  behavior: { label: "Behavioural deviation", max: 25, color: "bg-amber-500" },
  injection: { label: "Prompt injection", max: 35, color: "bg-red-500" },
} as const;

export function ScoreBars({
  sensitivity,
  behavior,
  injection,
}: {
  sensitivity: number | null;
  behavior: number | null;
  injection: number | null;
}) {
  const values = { sensitivity, behavior, injection };
  return (
    <div className="space-y-3">
      {(Object.keys(CATEGORY) as (keyof typeof CATEGORY)[]).map((key) => {
        const value = values[key] ?? 0;
        const meta = CATEGORY[key];
        return (
          <div key={key}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium text-slate-600">{meta.label}</span>
              <span className="tabular-nums text-slate-500">
                {value} / {meta.max}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div className={cx("h-2 rounded-full", meta.color)} style={{ width: `${(value / meta.max) * 100}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function FactorList({ factors }: { factors: RiskFactor[] }) {
  if (!factors.length) return <p className="text-sm text-slate-500">No risk factors.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {factors.map((f, i) => (
        <li key={i} className="flex items-start justify-between gap-3 py-2">
          <div>
            <p className="text-sm font-medium text-slate-800">{f.factor}</p>
            <p className="text-xs text-slate-500">{f.detail}</p>
          </div>
          <Badge tone={f.category === "injection" ? "red" : f.category === "behavior" ? "amber" : "blue"}>+{f.points}</Badge>
        </li>
      ))}
    </ul>
  );
}

export function RiskGauge({ score }: { score: number }) {
  // Semi-circular gauge drawn with SVG.
  const clamped = Math.max(0, Math.min(100, score));
  const angle = (clamped / 100) * 180;
  const rad = ((180 - angle) * Math.PI) / 180;
  const x = 60 + 48 * Math.cos(rad);
  const y = 60 - 48 * Math.sin(rad);
  const color = clamped >= 70 ? "#dc2626" : clamped >= 50 ? "#d97706" : clamped >= 30 ? "#2563eb" : "#059669";
  return (
    <svg viewBox="0 0 120 70" className="h-28 w-48" role="img" aria-label={`Risk score ${clamped} of 100`}>
      <path d="M12 60 A48 48 0 0 1 108 60" fill="none" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
      <path
        d={`M12 60 A48 48 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`}
        fill="none"
        stroke={color}
        strokeWidth="10"
        strokeLinecap="round"
      />
      <text x="60" y="55" textAnchor="middle" className="fill-slate-900" fontSize="20" fontWeight="700">
        {clamped}
      </text>
      <text x="60" y="68" textAnchor="middle" className="fill-slate-400" fontSize="7">
        out of 100
      </text>
    </svg>
  );
}

export function AccessRequestDetail({ request, compact = false }: { request: AccessRequest; compact?: boolean }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <DecisionBadge decision={request.decision} />
        <Badge tone="slate">{request.access_granted.replace(/_/g, " ")}</Badge>
        {request.approval_status && <Badge tone={request.approval_status === "APPROVED" ? "green" : request.approval_status === "DENIED" ? "red" : "amber"}>{request.approval_status}</Badge>}
        {request.is_simulated && <SimulatedBadge />}
        <span className="ml-auto text-xs text-slate-500">{formatDateTime(request.created_at)}</span>
      </div>

      <dl className={cx("grid grid-cols-2 gap-3 text-sm", !compact && "sm:grid-cols-4")}>
        <div>
          <dt className="text-xs text-slate-500">Agent</dt>
          <dd className="font-medium text-slate-800">{request.agent_code ?? request.claimed_agent_id}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Resource</dt>
          <dd className="break-all font-mono text-xs text-slate-800">{request.resource}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Action</dt>
          <dd className="font-medium text-slate-800">{request.action}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Risk score</dt>
          <dd>
            <RiskScore score={request.risk_score} />
          </dd>
        </div>
      </dl>

      <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{request.explanation}</div>

      {request.prompt && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Agent prompt / instruction</p>
          <p className="whitespace-pre-wrap rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-700">{request.prompt}</p>
        </div>
      )}

      <div className={cx("grid gap-5", !compact && "md:grid-cols-2")}>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Continuous authentication</p>
          <AuthChecks checks={request.auth_checks} />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Risk evaluation</p>
          {request.authenticated ? (
            <div className="space-y-4">
              <ScoreBars sensitivity={request.sensitivity_score} behavior={request.behavior_score} injection={request.injection_score} />
              <FactorList factors={request.risk_factors} />
            </div>
          ) : (
            <p className="text-sm text-slate-500">Not evaluated – authentication failed, so the request was blocked outright.</p>
          )}
        </div>
      </div>
    </div>
  );
}
