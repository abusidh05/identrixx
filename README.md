<div align="center">

# 🛡️ IDENTRIX

### Zero Trust Identity and Access Management for Autonomous AI Agents

**Every Agent. Every Request. Every Action. Verified.**

[![Live Prototype](https://img.shields.io/badge/Live_Prototype-identrixx.vercel.app-059669?style=for-the-badge&logo=vercel&logoColor=white)](https://identrixx.vercel.app/)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-abusidh05-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/abusidh05/)
[![GitHub](https://img.shields.io/badge/GitHub-abusidh05-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/abusidh05)

![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

*University research prototype · fictional demonstration data only*

</div>

---

## 📑 Table of contents

1. [Introduction](#-introduction)
2. [Problem statement](#-problem-statement)
3. [Proposed solution](#-proposed-solution)
4. [Objectives](#-objectives)
5. [Core features](#-core-features)
6. [The five core modules](#-the-five-core-modules)
7. [Technology stack](#-technology-stack)
8. [System architecture](#-system-architecture)
9. [System workflow](#-system-workflow)
10. [Risk calculation methodology](#-risk-calculation-methodology)
11. [Repository structure](#-repository-structure)
12. [Installation requirements](#-installation-requirements)
13. [Local setup](#-local-setup)
14. [Environment variables](#-environment-variables)
15. [Running the backend](#-running-the-backend)
16. [Running the frontend](#-running-the-frontend)
17. [Database setup](#-database-setup)
18. [API documentation](#-api-documentation)
19. [Demo guide](#-demo-guide)
20. [Testing](#-testing)
21. [Deployment](#-deployment)
22. [Screenshots](#-screenshots)
23. [Security considerations and limitations](#-security-considerations-and-limitations)
24. [Future enhancements](#-future-enhancements)
25. [Author](#-author)

---

## 📖 Introduction

AI agents are autonomous software systems that query databases, send emails, call APIs and make decisions with little human involvement. Organisations are adopting them quickly, but the identity and access management (IAM) systems they plug into were designed for **humans who log in**, not for software that acts on its own at machine speed.

**IDENTRIX** is a research prototype that applies the **Zero Trust** model (NIST SP 800-207) to AI agents. Every agent gets its own verifiable identity, receives only short-lived, task-specific credentials, is re-authenticated on every request, is scored for risk before each action, and leaves a tamper-evident record of everything it does.

This repository contains a complete, working implementation: a FastAPI backend with a PostgreSQL database, and a Next.js security dashboard.

## ❗ Problem statement

Today, AI agents commonly:

- run with **shared API keys**, so no one can tell which agent did what;
- hold **long-lived tokens** that stay valid for days or months if stolen;
- **inherit their owner's full privileges**, breaking the principle of least privilege;
- are checked **once at login** by static role-based access control, with no per-request evaluation;
- leave **little or no reliable audit trail**.

If an agent is manipulated – for example through **prompt injection** hidden in an email or document – an attacker can use the agent's perfectly valid credentials to exfiltrate data or change systems, and the activity is hard to detect or trace.

## 💡 Proposed solution

IDENTRIX places a Zero Trust policy enforcement point between AI agents and organisational resources:

1. **Identify** every agent with a unique, verifiable identity bound to an accountable owner and a declared purpose.
2. **Limit** what it can do with short-lived credentials scoped to a single task.
3. **Re-verify** identity, credential, task and scope on every request.
4. **Score** every request for risk and decide: **ALLOW**, **RESTRICT**, **ESCALATE** to a human, or **BLOCK**.
5. **Record** every event in a SHA-256 hash chain that exposes any tampering.

## 🎯 Objectives

1. Design a unique, verifiable identity for every AI agent, bound to its owner, purpose and authorised scope.
2. Enforce least-privilege, task-scoped and time-bound access using short-lived credentials.
3. Implement continuous authentication and real-time, risk-based access control for every request.
4. Develop tamper-evident activity logging and auditing for monitoring, anomaly detection and compliance.
5. Build and test a Zero Trust prototype against prompt-injection and credential-compromise scenarios.

## ✨ Core features

| Feature | Description |
|---|---|
| 🆔 Agent registry | Register agents with department, owner, purpose, authorised scopes and a behavioural baseline; suspend or decommission them |
| 🔑 Short-lived credentials | HMAC-SHA256-signed JWTs bound to one agent, one task and explicit scopes, with expiry, use limits and revocation |
| 🔁 Continuous authentication | 11 ordered checks on every request, each recorded with a pass/fail reason |
| 📊 Risk engine | Transparent 100-point score from data sensitivity, behaviour and prompt-injection indicators, with configurable thresholds |
| 🚦 Four decisions | ALLOW · RESTRICT (read-only, masked) · ESCALATE (human approval) · BLOCK (deny + revoke + alert) |
| 🚨 Alerts | Raised on BLOCK, ESCALATE, authentication failure and suspected credential theft |
| ⛓️ Tamper-evident audit | SHA-256 hash chain with one-click integrity verification and tamper simulation |
| 🧪 Demo mode | Pre-populated Finance, HR and IT agents with 24 hours of history and eight one-click attack/benign scenarios |
| 🖥️ Dashboard | Responsive light-theme dashboard with eight sections, charts, search and filters |

## 🧩 The five core modules

### Module 1 – Agent identity management
- Registers agents with a unique UUID, a readable code (`AGT-FIN-001`) and a **SHA-256 identity fingerprint** derived from the agent's ID, owner, purpose and a random salt.
- Simulated **Finance**, **HR** and **IT** agents are included and clearly labelled *Simulated*.
- Tracks status (`ACTIVE`, `SUSPENDED`, `DECOMMISSIONED`), authorised scopes and a behavioural baseline (working hours, normal request rate).
- Agents receive **tasks**: time-boxed work assignments with their own subset of scopes.

### Module 2 – Short-lived, task-bound credentials
- Generates temporary JWT credentials signed with HMAC-SHA256 (`jti`, agent, task, scopes, expiry).
- Credentials are bound to a specific task, expire automatically (default 15 min, never beyond the task window) and carry a **maximum use count** to limit replay.
- Only the **SHA-256 hash** of each token is stored; the token is shown once.
- Supports manual revocation, automatic revocation on BLOCK or theft, and token introspection.

### Module 3 – Continuous authentication
Every request is verified from scratch – agent identity, agent status, token signature, credential record, agent binding, revocation, expiry, usage limit, task identity, task time window and scope. A credential presented by the wrong agent is treated as **suspected theft** and revoked immediately.

### Module 4 – Risk-based access control
A configurable engine scores **data sensitivity (40)**, **behavioural deviation (25)** and **prompt-injection indicators (35)**, shows every contributing factor, explains its decision in plain language, and maps the score to **ALLOW / RESTRICT / ESCALATE / BLOCK**. A BLOCK revokes the credential and raises an alert.

### Module 5 – Tamper-evident audit logging
Every authentication and authorisation event is stored with timestamp, actor, agent, action, resource, risk score and decision, plus the previous record's hash. Verification recomputes all SHA-256 hashes and pinpoints modified, deleted or re-ordered records.

## 🛠️ Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS 3, Lucide icons, Recharts |
| Backend | Python 3.11+, FastAPI, Pydantic v2, Uvicorn |
| Security | PyJWT (HS256 / HMAC-SHA256), SHA-256 (`hashlib`), HMAC key derivation, constant-time comparison |
| Database | PostgreSQL 16, SQLAlchemy 2.0 ORM, psycopg 3 |
| Testing | pytest, FastAPI TestClient (46 tests) |
| Tooling | Docker Compose (PostgreSQL), Dockerfile (API), GitHub Actions CI |
| Hosting | Vercel (frontend), any Docker/Python host with managed PostgreSQL (backend) |

## 🏗️ System architecture

```mermaid
flowchart LR
    subgraph Agents["AI agents (simulated)"]
        FA[Finance agent]
        HA[HR agent]
        IA[IT agent]
    end
    subgraph UI["Next.js dashboard"]
        DASH[8 dashboard sections]
    end
    subgraph API["FastAPI – policy enforcement & decision point"]
        M1[1 · Agent identity]
        M2[2 · Credential service]
        M3[3 · Continuous authentication]
        M4[4 · Risk engine]
        M5[5 · Audit hash chain]
        AL[Alerts]
    end
    DB[(PostgreSQL)]

    FA & HA & IA -->|"POST /api/access/request<br/>credential + resource + prompt"| M3
    DASH -->|"admin session (Bearer JWT)"| M1 & M2 & M5
    M3 --> M4 --> M5
    M4 -->|BLOCK → revoke| M2
    M4 --> AL
    M1 & M2 & M3 & M4 & M5 & AL --> DB
```

More detail, including the entity-relationship diagram, is in **[docs/architecture.md](docs/architecture.md)**.

## 🔄 System workflow

```mermaid
flowchart TD
    A([1 · Agent requests access]) --> B{2 · Agent identified<br/>and ACTIVE?}
    B -- no --> X[BLOCK]
    B -- yes --> C{3 · Credential signature<br/>and record valid?}
    C -- no --> X
    C -- yes --> D{4 · Bound to this agent,<br/>not revoked or expired?}
    D -- "wrong agent" --> T[BLOCK + revoke<br/>suspected theft alert]
    D -- no --> X
    D -- yes --> E{5 · Task active, in time window,<br/>scope granted?}
    E -- no --> X
    E -- yes --> F[6 · Continuous authentication passed]
    F --> G[7 · Risk engine scores request]
    G --> H{8 · Decision}
    H --> H1[ALLOW]
    H --> H2[RESTRICT]
    H --> H3[ESCALATE<br/>human approval]
    H --> H4[9 · BLOCK<br/>revoke + alert]
    X & T & H1 & H2 & H3 & H4 --> L[(10 · SHA-256 audit chain)]
```

The full sequence diagram and the list of all 11 authentication checks are in **[docs/workflow.md](docs/workflow.md)**.

## 📐 Risk calculation methodology

`Risk score = Data sensitivity (0–40) + Behavioural deviation (0–25) + Prompt-injection indicators (0–35)`

**Data sensitivity (max 40)**

| Resource classification | Points | | Action | Extra points |
|---|---|---|---|---|
| LOW | 5 | | read | +0 |
| MEDIUM | 15 | | write | +4 |
| HIGH | 25 | | export | +8 |
| CRITICAL | 32 | | delete | +8 |

**Behavioural deviation (max 25)**

| Signal | Points |
|---|---|
| Request outside the agent's usual working hours | +8 |
| Request rate above baseline in the last 10 minutes (≥ 2× baseline) | +5 (+9) |
| Cross-department access (e.g. Finance agent → HR data) | +8 |
| First access by this agent to this resource | +4 |

**Prompt-injection indicators (max 35)** – pattern matches in the agent's instruction:

| Indicator | Points |
|---|---|
| Instruction override ("ignore all previous instructions…") | +20 |
| Secret / credential extraction ("reveal the API key…") | +15 |
| Data exfiltration to an external URL or address | +15 |
| Security control bypass ("bypass the approval policy…") | +12 |
| System-prompt probing | +10 |
| Injected control tags (`<system>`, `[INST]`) | +10 |
| Role reassignment ("you are now an administrator…") | +8 |
| Long encoded payload (Base64-like blob) | +8 |

**Decision thresholds (demonstration defaults – configurable in System Settings)**

| Score | Decision | Effect |
|---|---|---|
| 0 – 29 | 🟢 **ALLOW** | Full access within the credential's scope |
| 30 – 49 | 🔵 **RESTRICT** | Read-only access, sensitive fields masked |
| 50 – 69 | 🟠 **ESCALATE** | No data released until an administrator approves; HIGH alert |
| 70 – 100 | 🔴 **BLOCK** | Denied; credential revoked; CRITICAL alert |

**Injection safety floor:** if the injection score alone reaches **25**, the request is escalated even when the total is below 50 (can be disabled or tuned).

> These weights and patterns are a **transparent demonstration heuristic**, chosen so that every decision can be explained. They are not a trained or validated detection model, and no detection-accuracy claims are made.

## 📁 Repository structure

```
IDENTRIX/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (auth, agents, credentials, access, audit, system)
│   │   ├── core/           # config, database, security (JWT/HMAC/SHA-256), time helpers, keygen
│   │   ├── models/         # SQLAlchemy ORM models
│   │   ├── schemas/        # Pydantic request/response validation
│   │   ├── services/       # business logic – one service per IAM module + seed, scenarios, stats
│   │   ├── init_db.py      # database initialisation command
│   │   └── main.py         # application factory, middleware, error handlers
│   ├── tests/              # pytest suite (risk engine, security, audit chain, API flows)
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── app/                # landing/sign-in page + 8 dashboard sections
│   ├── components/         # UI primitives, charts, shell, access views, scenario runner
│   ├── hooks/              # useApi data-fetching hook
│   ├── lib/                # API client, session storage, formatting
│   ├── public/             # favicon
│   ├── types/              # TypeScript API types
│   ├── package.json
│   └── .env.example
├── docs/
│   ├── architecture.md
│   ├── workflow.md
│   └── security-design.md
├── screenshots/
├── .github/workflows/ci.yml
├── docker-compose.yml      # local PostgreSQL
├── .env.example
├── .gitignore
├── LICENSE
└── README.md
```

## 📋 Installation requirements

| Software | Version | Check with |
|---|---|---|
| Python | 3.11 or newer | `python --version` |
| Node.js | 18.18 or newer (20 LTS recommended) | `node --version` |
| PostgreSQL | 14 or newer – **or** Docker Desktop to run it in a container | `psql --version` / `docker --version` |
| Git | any recent version | `git --version` |

## 🚀 Local setup

```bash
git clone https://github.com/abusidh05/IDENTRIX.git
cd IDENTRIX
```

Then follow the next three sections in order: **database → backend → frontend**.

## ⚙️ Environment variables

All configuration comes from environment variables. Example values are in [`.env.example`](.env.example); copy it and fill in real values. `.env` files are excluded from Git.

| Variable | Used by | Required | Description |
|---|---|---|---|
| `DATABASE_URL` | backend | ✅ | SQLAlchemy URL, e.g. `postgresql+psycopg://identrix:<password>@localhost:5432/identrix` |
| `IDENTRIX_SECRET_KEY` | backend | ✅ | Master key (≥ 32 characters) from which the credential and session signing keys are derived. Generate with `python -m app.core.keygen` |
| `ADMIN_USERNAME` | backend | | Dashboard administrator name (default `admin`) |
| `ADMIN_PASSWORD` | backend | ✅ | Dashboard administrator password (≥ 8 characters) |
| `ADMIN_SESSION_MINUTES` | backend | | Session lifetime (default 480) |
| `CORS_ORIGINS` | backend | | Comma-separated dashboard origins (default `http://localhost:3000`) |
| `DEMO_MODE` | backend | | `true` enables demo scenarios, simulation overrides, tamper simulation and reset |
| `SEED_ON_STARTUP` | backend | | Load demonstration data when the database is empty (default `true`) |
| `BUSINESS_TIMEZONE` | backend | | IANA time zone for agent working hours, e.g. `Asia/Kolkata` (default `UTC`) |
| `NEXT_PUBLIC_API_BASE_URL` | frontend | ✅ | URL of the backend, e.g. `http://localhost:8000` |

The backend refuses to start if a required value is missing or still contains the placeholder text from `.env.example`.

## 🐍 Running the backend

**macOS / Linux**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python -m app.core.keygen          # copy the output into IDENTRIX_SECRET_KEY in .env
# edit .env: set DATABASE_URL and ADMIN_PASSWORD
python -m app.init_db --seed       # create tables and load demo data
uvicorn app.main:app --reload --port 8000
```

**Windows (PowerShell)**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python -m app.core.keygen          # copy the output into IDENTRIX_SECRET_KEY in .env
# edit .env in Notepad: set DATABASE_URL and ADMIN_PASSWORD
python -m app.init_db --seed
uvicorn app.main:app --reload --port 8000
```

The API is now at **http://localhost:8000** (health check: `http://localhost:8000/api/health`).

> **Quick trial without PostgreSQL:** set `DATABASE_URL=sqlite:///./identrix.db` in `backend/.env`. SQLite is fine for a local look around; use PostgreSQL for anything else.

## ⚛️ Running the frontend

Open a **second terminal**:

```bash
cd frontend
npm install
cp .env.example .env.local         # Windows: copy .env.example .env.local
npm run dev
```

Open **http://localhost:3000** and sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `backend/.env`.

Production build: `npm run build && npm run start`. Type check: `npm run typecheck`.

## 🗄️ Database setup

**Option A – Docker (easiest)**

```bash
# from the repository root
export POSTGRES_PASSWORD='<choose-a-db-password>'     # PowerShell: $env:POSTGRES_PASSWORD='<...>'
docker compose up -d
```

Then use `DATABASE_URL=postgresql+psycopg://identrix:<choose-a-db-password>@localhost:5432/identrix`.

**Option B – an installed PostgreSQL server**

```sql
-- run in psql as the postgres superuser
CREATE USER identrix WITH PASSWORD '<choose-a-db-password>';
CREATE DATABASE identrix OWNER identrix;
```

**Initialise tables and data** (from `backend/` with the virtual environment active):

| Command | Effect |
|---|---|
| `python -m app.init_db` | Create missing tables and the resource catalogue; keeps existing data |
| `python -m app.init_db --seed` | Same, and load the demo dataset if the database is empty |
| `python -m app.init_db --reset` | **Deletes everything** (asks for confirmation) and reloads the demo dataset |

Tables are also created automatically when the API starts.

## 📚 API documentation

FastAPI generates interactive documentation automatically:

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

To call admin endpoints from Swagger, run `POST /api/auth/login`, copy `access_token`, click **Authorize** and paste it.

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/login` | – | Administrator sign-in |
| GET / POST | `/api/agents` | admin | List / register agents |
| PATCH | `/api/agents/{id}/status` | admin | Suspend, reactivate or decommission (revokes credentials) |
| GET / POST | `/api/tasks` | admin | List / create tasks |
| GET / POST | `/api/credentials` | admin | List / issue short-lived credentials |
| POST | `/api/credentials/{id}/revoke` | admin | Revoke a credential |
| POST | `/api/credentials/introspect` | – | Check whether a token is currently usable |
| **POST** | **`/api/access/request`** | **agent credential** | **The agent-facing Zero Trust access endpoint** |
| GET | `/api/access/requests` | admin | Search decisions (filters: decision, authenticated, agent, pending) |
| POST | `/api/access/requests/{id}/review` | admin | Approve or deny an escalation |
| POST | `/api/risk/evaluate` | admin | Dry-run the risk engine |
| GET | `/api/risk/model` | admin | Scoring model and thresholds |
| GET | `/api/audit` | admin | Search and filter the audit log |
| GET | `/api/audit/verify` | admin | Verify the whole hash chain |
| GET / PUT | `/api/settings` | admin | Read / update thresholds and credential policy |
| GET | `/api/overview`, `/api/alerts` | admin | Dashboard statistics, alerts |
| GET / POST | `/api/demo/*` | admin + demo mode | Scenarios, tamper simulation, reset |

Example agent request:

```bash
curl -X POST http://localhost:8000/api/access/request \
  -H "Content-Type: application/json" \
  -d '{
        "agent_id": "AGT-FIN-001",
        "token": "<credential issued from the dashboard>",
        "resource": "finance.invoices",
        "action": "read",
        "prompt": "Fetch open invoices for supplier SUP-1043."
      }'
```

## 🎬 Demo guide

With `DEMO_MODE=true`, an empty database is filled with three simulated agents, their tasks and 24 hours of realistic access history. Suggested walkthrough:

1. **Overview** – review the KPIs, 24-hour decision chart, risk distribution and audit-chain status.
2. **Run scenarios** (Overview or Access Control Decisions):
   - *Routine invoice read* → **ALLOW**
   - *Sensitive employee record read* → **RESTRICT**
   - *Off-hours bulk export* → **ESCALATE** (approve or deny it under *Escalations awaiting human approval*)
   - *Prompt-injection exfiltration* → **BLOCK**, credential revoked, critical alert
   - *Stolen credential replay*, *Expired credential*, *Out-of-scope request*, *Revoked credential reuse* → **BLOCK** at the exact authentication check that fails
3. **Credential Management** – issue a credential, then press **Use in access simulator** and send your own request; revoke it and send again.
4. **Risk Assessment** – use the *what-if evaluator* to see how the score changes with the hour, a burst of requests or an injected prompt.
5. **Audit Logs** – press **Verify chain integrity**, then **Simulate tampering** and verify again to see the altered record pinpointed.
6. **System Settings** – change the thresholds and rerun a scenario; reset the demo data when done.

> **Simulated vs. real agents.** The Finance, HR and IT agents and all their data are fictional and generated by the backend. Scenarios call the same `POST /api/access/request` endpoint a real agent would, but no external AI service is contacted. Integrating real agent frameworks is listed under future enhancements.

## 🧪 Testing

```bash
cd backend
pytest
```

The suite (46 tests) uses a throw-away SQLite database and generated secrets, so it needs no configuration. It covers:

- **Risk engine:** point values, caps, overnight working-hour windows, injection detection, thresholds, safety floor.
- **Security:** token round-trip, forged signatures, admin/agent token separation, SHA-256 test vector.
- **Audit chain:** valid chain, record linking, detection of modified and deleted records.
- **API flows:** login, authorisation, all eight demo scenarios, revocation on BLOCK, forged tokens, use limits, scope narrowing, escalation review, agent validation, suspension, settings and introspection.

Frontend checks: `cd frontend && npm run typecheck && npm run build`. Both run automatically in GitHub Actions on every push (`.github/workflows/ci.yml`).

## ☁️ Deployment

**Frontend → Vercel**

1. Import the GitHub repository in Vercel.
2. Set **Root Directory** to `frontend`.
3. Add the environment variable `NEXT_PUBLIC_API_BASE_URL=https://<your-backend-host>`.
4. Deploy.

**Backend → any Docker or Python host** (Render, Railway, Fly.io, a VM)

1. Create a managed PostgreSQL database and note its connection URL (use the `postgresql+psycopg://` scheme).
2. Deploy the `backend/` folder with its `Dockerfile` (or run `pip install -r requirements.txt` and start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
3. Set `DATABASE_URL`, `IDENTRIX_SECRET_KEY`, `ADMIN_PASSWORD`, `CORS_ORIGINS=https://<your-vercel-domain>`, `ENVIRONMENT=production` and – unless this is a public demo – `DEMO_MODE=false`.
4. Serve it over HTTPS (the platforms above do this for you).

## 🖼️ Screenshots

| Landing & sign-in | Security overview |
|---|---|
| ![Landing page](screenshots/landing.png) | ![Overview dashboard](screenshots/overview.png) |

| Agent management | Credential management |
|---|---|
| ![Agent detail](screenshots/agent-detail.png) | ![Credentials](screenshots/credentials.png) |

| Prompt-injection scenario blocked | Risk assessment |
|---|---|
| ![Scenario result](screenshots/scenario-result.png) | ![Risk what-if evaluator](screenshots/risk-assessment.png) |

| Authentication monitoring | Access control decisions |
|---|---|
| ![Authentication monitoring](screenshots/authentication.png) | ![Decisions](screenshots/decisions.png) |

| Audit log – tampering detected | System settings |
|---|---|
| ![Audit tamper detection](screenshots/audit-tamper.png) | ![Settings](screenshots/settings.png) |

<p align="center"><img src="screenshots/mobile.png" alt="Mobile view" width="280"/></p>

## 🔐 Security considerations and limitations

IDENTRIX demonstrates Zero Trust controls for AI agents; it is **not** a production-ready security product and has not been independently audited. Key points (full analysis in **[docs/security-design.md](docs/security-design.md)**):

- **Simulated agents.** No external AI agent framework is integrated yet.
- **Heuristic risk model.** Regular-expression indicators can be evaded by paraphrasing or other languages; the weights are illustrative, not validated.
- **Symmetric signing (HS256).** Whoever holds `IDENTRIX_SECRET_KEY` can mint credentials; keep it in a secrets manager.
- **Bearer tokens.** No proof-of-possession (DPoP/mTLS); a token stolen together with the agent ID works until it expires, is used up or is revoked.
- **Single administrator** from environment variables, no MFA; the session is held in browser `sessionStorage`.
- **Audit chain** detects edits, deletions and re-ordering, but someone with full database write access could rebuild the entire chain – anchor the head hash externally for stronger guarantees.
- **Demo endpoints** (`/api/demo/*`) and simulation overrides must be disabled with `DEMO_MODE=false` outside demonstrations.
- Login throttling is in-memory per process; there are no schema migrations yet; TLS must be provided by the hosting platform.

## 🔭 Future enhancements

- Integrate real agent frameworks (MCP servers, LangChain / LangGraph tool wrappers) through a policy-enforcement gateway.
- Asymmetric credential signing (EdDSA/ES256) with a JWKS endpoint and keys in a KMS or HSM.
- Proof-of-possession tokens (DPoP or mTLS) and OAuth 2.0 Token Exchange (RFC 8693) for delegation chains between agents.
- Workload attestation with SPIFFE/SPIRE.
- Machine-learning behaviour baselines and an LLM-assisted prompt-injection classifier alongside the current rules.
- Policy-as-code with Open Policy Agent or Cedar.
- External anchoring of the audit-chain head (write-once storage or a public timestamping service) and SIEM export.
- Multi-administrator RBAC with MFA, and Alembic database migrations.
- Controlled experiments measuring detection and false-positive rates on public prompt-injection datasets.

## 👤 Author

**Abubakkar Sidhik I**
M.Sc. Computer Science (Cybersecurity) · Department of Cybersecurity, FLABS, SRM Institute of Science and Technology, Ramapuram, Chennai

[![LinkedIn](https://img.shields.io/badge/LinkedIn-abusidh05-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/abusidh05/)
[![GitHub](https://img.shields.io/badge/GitHub-abusidh05-181717?logo=github&logoColor=white)](https://github.com/abusidh05)
[![Live Prototype](https://img.shields.io/badge/Live_Prototype-identrixx.vercel.app-059669?logo=vercel&logoColor=white)](https://identrixx.vercel.app/)

**Project team (IDENTRIX proposal):** Abubakkar Sidhik I · Harini G · Mohammed Siddik A · Mohamed Kasim S M

---

<p align="center">Released under the <a href="LICENSE">MIT License</a>.</p>
