# IDENTRIX – System Architecture

IDENTRIX is split into three tiers: a Next.js dashboard (control plane UI), a FastAPI service (policy enforcement and decision point), and a PostgreSQL database (identities, credentials, decisions and the audit chain).

## Component diagram

```mermaid
flowchart LR
    subgraph Agents["AI agents (simulated in this prototype)"]
        FA["Finance agent<br/>AGT-FIN-001"]
        HA["HR agent<br/>AGT-HR-001"]
        IA["IT agent<br/>AGT-IT-001"]
    end

    subgraph UI["Next.js dashboard (Vercel)"]
        D1[Overview]
        D2[Agents · Credentials]
        D3[Authentication · Risk · Decisions]
        D4[Audit logs · Settings]
    end

    subgraph API["FastAPI service"]
        R1["/api/access/request<br/>agent-facing endpoint"]
        R2["/api/* admin endpoints<br/>(admin session JWT)"]
        M1[Module 1<br/>Agent identity]
        M2[Module 2<br/>Credential service]
        M3[Module 3<br/>Continuous authentication]
        M4[Module 4<br/>Risk engine]
        M5[Module 5<br/>Audit hash chain]
        AL[Alert service]
    end

    DB[(PostgreSQL)]

    FA & HA & IA -->|credential + request| R1
    UI -->|HTTPS + Bearer session| R2
    R1 --> M3 --> M4 --> M5
    M3 -. reads .-> M1
    M3 -. reads .-> M2
    M4 -->|BLOCK| M2
    M4 -->|ESCALATE / BLOCK| AL
    R2 --> M1 & M2 & M5
    M1 & M2 & M3 & M4 & M5 & AL --> DB
```

## Backend layout

| Layer | Path | Responsibility |
|---|---|---|
| Configuration | `app/core/config.py` | Reads every secret from environment variables; rejects placeholder values |
| Security primitives | `app/core/security.py` | SHA-256 hashing, HMAC key derivation, agent-credential and admin-session JWTs |
| Persistence | `app/core/database.py`, `app/models/` | SQLAlchemy 2.0 engine, session and ORM models |
| Validation | `app/schemas/models.py` | Pydantic request/response schemas, scope format rules |
| Services | `app/services/` | All business logic (one module per IAM module, plus alerts, seed, scenarios, stats) |
| API | `app/api/` | Thin FastAPI routers that call services |

Services never depend on FastAPI, so they are unit-testable without HTTP. The risk engine (`risk_engine.py`) is a set of pure functions with no database access.

## Data model

```mermaid
erDiagram
    AGENTS ||--o{ TASKS : "is assigned"
    AGENTS ||--o{ CREDENTIALS : "holds"
    TASKS ||--o{ CREDENTIALS : "scopes"
    AGENTS ||--o{ ACCESS_REQUESTS : "makes"
    CREDENTIALS ||--o{ ACCESS_REQUESTS : "presented in"
    ACCESS_REQUESTS ||--o{ ALERTS : "raises"
    RESOURCES ||..o{ ACCESS_REQUESTS : "targeted by (name)"

    AGENTS {
        string id PK
        string agent_code UK
        string department
        string owner_email
        text purpose
        json allowed_scopes
        string status
        int baseline_start_hour
        int baseline_end_hour
        int baseline_max_requests_per_10min
        string identity_fingerprint UK
        bool is_simulated
    }
    TASKS {
        string id PK
        string agent_id FK
        json allowed_scopes
        datetime valid_from
        datetime valid_until
        string status
    }
    CREDENTIALS {
        string id PK
        string jti UK
        string agent_id FK
        string task_id FK
        string token_hash UK
        json scopes
        datetime expires_at
        int max_uses
        int use_count
        datetime revoked_at
    }
    RESOURCES {
        int id PK
        string name UK
        string department
        string sensitivity
    }
    ACCESS_REQUESTS {
        string id PK
        string agent_id FK
        string credential_id FK
        string resource
        string action
        json auth_checks
        int risk_score
        json risk_factors
        string decision
        string approval_status
    }
    ALERTS {
        string id PK
        string severity
        string access_request_id FK
        bool acknowledged
    }
    AUDIT_LOGS {
        int sequence UK
        datetime timestamp
        string event_type
        string actor
        int risk_score
        string decision
        json details
        string prev_hash
        string record_hash UK
    }
    AUDIT_CHAIN_HEAD {
        int id PK
        int last_sequence
        string last_hash
    }
    SYSTEM_SETTINGS {
        int id PK
        int restrict_threshold
        int escalate_threshold
        int block_threshold
        int credential_ttl_minutes
    }
```

`AUDIT_CHAIN_HEAD` is a single row that is locked with `SELECT … FOR UPDATE` (on PostgreSQL) whenever a record is appended, so two concurrent requests can never both link to the same previous hash.

## Frontend layout

| Path | Purpose |
|---|---|
| `app/page.tsx` | Landing page and administrator sign-in |
| `app/dashboard/layout.tsx` | Session guard and dashboard shell |
| `app/dashboard/*/page.tsx` | The eight dashboard sections |
| `components/` | Reusable UI (`ui.tsx`), charts, access-request views, scenario runner, toasts |
| `hooks/useApi.ts` | Small data-fetching hook with loading / error / reload |
| `lib/api.ts` | Typed API client with error handling and session expiry |
| `types/index.ts` | TypeScript mirrors of the API schemas |

The dashboard is a static Next.js build (every page is client-rendered against the API), which deploys to Vercel without server configuration.

## Simulated versus real agents

All agents in the demonstration dataset are flagged `is_simulated = true` and labelled **Simulated** in the UI. Demo scenarios act as an orchestrator: they issue a credential and call the same `POST /api/access/request` endpoint a real agent would call. No external AI service is contacted. A real agent integration (for example an MCP server or a LangChain tool wrapper) would call that endpoint before each tool invocation and honour the returned decision; this integration is listed under future work.
