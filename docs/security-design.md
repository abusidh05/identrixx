# IDENTRIX – Security Design

This document explains the security mechanisms in the prototype, the threats they address, and – just as importantly – what they do **not** protect against. IDENTRIX is a research and demonstration implementation; it has not been independently audited and should not be deployed to protect real data without further hardening.

## Design principles (NIST SP 800-207)

| Zero Trust tenet | How IDENTRIX applies it to AI agents |
|---|---|
| All resources are protected regardless of network location | Every resource access goes through `POST /api/access/request`; there is no trusted internal path |
| Access is granted per session / per request | Each request is re-authenticated and re-scored; credentials are short-lived and use-limited |
| Access is determined by dynamic policy | The risk engine combines data sensitivity, behaviour and prompt content with configurable thresholds |
| Integrity and security posture are monitored | Every authentication and authorisation event is written to a tamper-evident audit chain; alerts are raised on BLOCK, ESCALATE and authentication failure |
| Least privilege | Scopes are narrowed three times: agent ⊇ task ⊇ credential |

## Mechanisms

### Agent identity
* Each agent receives a random UUID, a human-readable code (`AGT-FIN-001`) and a **SHA-256 identity fingerprint** computed over its ID, owner, declared purpose, registration time and a random salt.
* An agent must have an accountable owner (name and email) and a declared purpose.
* Suspending or decommissioning an agent revokes all of its live credentials immediately.

### Credentials
* Format: JWT signed with **HMAC-SHA256** (HS256). Claims: `sub` (agent ID), `task_id`, `scopes`, `jti`, `iat`, `nbf`, `exp`, `iss`, `aud`, `typ`.
* **Key separation:** agent credentials and admin sessions are signed with different keys, each derived from `IDENTRIX_SECRET_KEY` with HMAC-SHA256 and a purpose label. A token of one type is rejected as the other.
* **Storage:** only `SHA-256(token)` is stored. The token is shown once at issue time.
* **Short-lived:** default 15 minutes (configurable 1–120) and never longer than the task's own window.
* **Task-bound:** scopes must be a subset of the task's scopes, which must be a subset of the agent's scopes.
* **Replay limits:** each credential has `max_uses`; each successful authentication consumes one use.
* **Revocation:** administrators can revoke at any time; the system revokes automatically on BLOCK, on suspected theft, and when an agent or task is deactivated.
* Signature verification uses PyJWT; hash comparison uses `hmac.compare_digest`.

### Continuous authentication
Eleven ordered checks run on every request (see [workflow.md](workflow.md)). The first failure stops evaluation, is recorded with a precise reason, raises an alert, and results in BLOCK. A credential presented by an agent other than the one it was issued to is treated as **suspected theft**: it is revoked and a CRITICAL alert is raised.

### Risk-based access control
* Score = data sensitivity (max 40) + behavioural deviation (max 25) + prompt-injection indicators (max 35).
* Default thresholds: RESTRICT ≥ 30, ESCALATE ≥ 50, BLOCK ≥ 70; editable at runtime, validated so that `0 < RESTRICT < ESCALATE < BLOCK ≤ 100`.
* **Injection safety floor:** an injection score ≥ 25 escalates the request even when the total is low.
* Every decision stores its contributing factors and a human-readable explanation.

### Tamper-evident audit log
* `record_hash = SHA-256(canonical JSON of {sequence, timestamp, event_type, actor, agent, action, resource, risk_score, decision, details, prev_hash})`.
* Records are appended inside the same database transaction as the event they describe.
* The chain head row is locked (`SELECT … FOR UPDATE` on PostgreSQL) during append to prevent forks.
* `GET /api/audit/verify` recomputes every hash and checks sequence continuity, every `prev_hash` link and the stored chain head. It reports the first broken record and the type of problem (content altered, link broken, sequence gap, truncation).

### API hardening
* Pydantic validation on every input (scope format, lengths, enumerations, numeric ranges).
* Uniform JSON errors; unexpected exceptions return a generic message with an error ID (details only in server logs).
* CORS restricted to configured origins; security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store`).
* Administrator sign-in compares credentials in constant time and locks a client out for 5 minutes after 5 failed attempts.
* Secrets are read only from environment variables; placeholder values from `.env.example` are rejected at start-up.

## Threat coverage

| Threat | Mitigation in IDENTRIX | Remaining risk |
|---|---|---|
| Prompt injection makes an agent exfiltrate data | Injection indicators + sensitivity drive ESCALATE/BLOCK; BLOCK revokes the credential | Pattern matching can be evaded by paraphrasing or other languages |
| Stolen / leaked credential | Short lifetime, use limit, agent binding, revocation, only hashes stored | A token stolen *together with* the agent ID can be used until it expires or is revoked (no proof-of-possession) |
| Over-privileged agent | Three-level scope narrowing, per-request scope check | Scope granularity is resource:action, not row/field level |
| Forged token | HMAC signature with derived keys | Anyone holding `IDENTRIX_SECRET_KEY` can mint tokens |
| Insider edits audit records | Hash chain detects any modified, deleted or re-ordered record | An attacker with full DB write access could rebuild the **entire** chain; mitigate by anchoring the head hash externally |
| Brute-force admin login | Constant-time compare, per-client lockout | Lockout is in-memory and per process |

## Known limitations

1. **Simulated agents.** Agent behaviour is generated by the demo; no external AI agent framework is integrated.
2. **Heuristic risk model.** Weights and regular expressions are transparent demonstration heuristics, not a validated detection model. No accuracy or detection-rate claims are made.
3. **Symmetric signing.** HS256 means the API both signs and verifies. A multi-service deployment should use asymmetric keys (EdDSA/ES256) with a JWKS endpoint and keys held in a KMS/HSM.
4. **No proof-of-possession.** Credentials are bearer tokens; DPoP or mTLS binding would stop replay from another host.
5. **Single administrator.** One admin account from environment variables, no MFA, no role separation; the session token is kept in browser `sessionStorage`, which is readable by script if an XSS flaw existed.
6. **Demo endpoints.** `/api/demo/*` (scenario runner, tamper simulation, reset) and the `simulation` overrides on access requests are enabled only when `DEMO_MODE=true`. Always set `DEMO_MODE=false` outside demonstrations.
7. **No external anchoring of the audit chain** and no write-once storage.
8. **No schema migrations.** Tables are created with `create_all`; schema changes require a reset (Alembic is planned).
9. **TLS is not terminated by the app.** Deploy behind HTTPS (Vercel, Render and similar platforms provide this).
