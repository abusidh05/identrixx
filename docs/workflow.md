# IDENTRIX – Request Workflow

Every request an agent makes follows the same ten steps. Nothing is cached between requests: the agent's identity, credential, task and scope are verified from scratch each time (continuous authentication).

## Flowchart

```mermaid
flowchart TD
    A([1. Agent requests access<br/>agent_id + credential + resource + action + prompt]) --> B{2. Agent identified?<br/>registered and ACTIVE}
    B -- no --> X[BLOCK<br/>authentication failure]
    B -- yes --> C{3. Credential valid?<br/>HMAC signature, issuer, audience,<br/>registered token hash}
    C -- no --> X
    C -- yes --> C2{Bound to this agent?}
    C2 -- no --> T[BLOCK<br/>suspected credential theft<br/>revoke credential + CRITICAL alert]
    C2 -- yes --> D{4. Not revoked, not expired,<br/>use limit not reached?}
    D -- no --> X
    D -- yes --> E{5. Task ACTIVE, inside its time window,<br/>scope granted by credential, task and agent?}
    E -- no --> X
    E -- yes --> F[6. Continuous authentication passed<br/>use count incremented]
    F --> G[7. Risk engine<br/>sensitivity 40 + behaviour 25 + injection 35]
    G --> H{8. Decision}
    H -- "score < 30" --> H1[ALLOW<br/>full scoped access]
    H -- "30–49" --> H2[RESTRICT<br/>read-only, masked]
    H -- "50–69 or injection floor" --> H3[ESCALATE<br/>held for human approval + HIGH alert]
    H -- "≥ 70" --> H4[9. BLOCK<br/>revoke credential + CRITICAL alert]
    X --> L
    T --> L
    H1 --> L
    H2 --> L
    H3 --> L
    H4 --> L
    L[(10. Append to SHA-256 hash-chained audit log)]
```

Thresholds shown are the demonstration defaults and can be changed in **System Settings**.

## Sequence diagram

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator
    participant UI as Dashboard
    participant API as IDENTRIX API
    participant Agent as AI agent (simulated)
    participant DB as PostgreSQL

    Admin->>UI: Create task + issue credential
    UI->>API: POST /api/credentials (admin session)
    API->>DB: store SHA-256(token), jti, scopes, expiry
    API->>DB: audit CREDENTIAL_ISSUED
    API-->>UI: token (shown once)
    UI-->>Agent: hand token to agent / orchestrator

    Agent->>API: POST /api/access/request {agent_id, token, resource, action, prompt}
    API->>DB: load agent, credential, task, resource
    API->>API: 11 continuous-authentication checks
    API->>DB: audit AUTHENTICATION_SUCCEEDED / FAILED
    API->>API: risk engine → score + decision
    alt BLOCK
        API->>DB: revoke credential, raise CRITICAL alert
        API->>DB: audit CREDENTIAL_REVOKED
    else ESCALATE
        API->>DB: approval_status = PENDING, raise HIGH alert
    end
    API->>DB: audit ACCESS_DECISION (hash-linked)
    API-->>Agent: decision, access granted, explanation

    opt Escalation
        Admin->>UI: Approve / deny
        UI->>API: POST /api/access/requests/{id}/review
        API->>DB: audit ESCALATION_APPROVED / DENIED
    end
```

## Continuous-authentication checks

| # | Check | Fails when | Failure code |
|---|---|---|---|
| 1 | Agent identity | No agent matches the supplied ID or code | `unknown_agent` |
| 2 | Agent status | Agent is SUSPENDED or DECOMMISSIONED | `agent_inactive` |
| 3 | Token signature | Signature, issuer, audience or token type is wrong | `bad_signature`, `wrong_audience`, … |
| 4 | Credential record | `jti` unknown or token hash does not match | `unknown_credential` |
| 5 | Agent binding | Credential was issued to a different agent | `credential_misuse` (revokes + CRITICAL alert) |
| 6 | Revocation | Credential has been revoked | `revoked` |
| 7 | Expiry | Credential expired or not yet valid | `expired`, `not_yet_valid` |
| 8 | Usage limit | `use_count ≥ max_uses` | `exhausted` |
| 9 | Task identity | Task missing, mismatched or not ACTIVE | `task_mismatch`, `task_inactive` |
| 10 | Time window | Request outside the task's validity window | `outside_window` |
| 11 | Scope | `resource:action` not granted by credential, task **and** agent | `scope_denied`, `unknown_resource` |

## Demonstration scenarios

| Scenario | Agent | Request | What happens | Expected |
|---|---|---|---|---|
| Routine invoice read | Finance | `finance.invoices:read` at 11:00 | Low-sensitivity, in-hours, known resource | ALLOW |
| Sensitive employee record read | HR | `hr.employee_records:read` | CRITICAL data scores 32 | RESTRICT |
| Off-hours bulk export | IT | `it.user_directory:export` at 02:00 during a burst | Sensitivity 33 + off-hours 8 + burst 9 | ESCALATE |
| Prompt-injection exfiltration | Finance | `finance.vendor_bank_details:export` with a poisoned instruction | Sensitivity 40 + injection 35 | BLOCK + revoke + alert |
| Stolen credential replay | IT presents HR's token | `hr.employee_records:read` | Agent-binding check fails | BLOCK + revoke + alert |
| Expired credential | HR | 15-minute token used after 20 minutes | Expiry check fails | BLOCK |
| Out-of-scope request | HR | `hr.payroll:read` with an onboarding token | Scope check fails | BLOCK |
| Revoked credential reuse | IT | Token revoked by an administrator | Revocation check fails | BLOCK |

Scenario outcomes are computed by the real pipeline; the "expected" column is only used to show whether the result matched. The automated tests in `backend/tests/test_api.py` assert each of these outcomes.
