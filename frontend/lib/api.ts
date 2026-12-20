// Typed client for the IDENTRIX FastAPI backend.

import { clearSession, loadSession } from "@/lib/session";
import type {
  AccessDecision,
  AccessRequest,
  Agent,
  Alert,
  AuditRecord,
  ChainVerification,
  Credential,
  CredentialIssued,
  Overview,
  Page,
  Resource,
  RiskEvaluation,
  RiskModel,
  Scenario,
  ScenarioResult,
  Settings,
  Task,
} from "@/types";

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  details?: { field: string; message: string }[];

  constructor(status: number, message: string, details?: { field: string; message: string }[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${API_BASE_URL}/api${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function request<T>(method: string, path: string, body?: unknown, query?: Query, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const session = loadSession();
    if (session) headers.Authorization = `Bearer ${session.token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, `Cannot reach the IDENTRIX API at ${API_BASE_URL}. Is the backend running?`);
  }

  if (response.status === 401 && auth) {
    clearSession();
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/dashboard")) {
      window.location.href = "/?expired=1";
    }
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message =
      (data && (data.detail as string)) || `Request failed with status ${response.status}`;
    const details = data?.errors as { field: string; message: string }[] | undefined;
    const full = details?.length ? `${message} ${details.map((d) => `${d.field}: ${d.message}`).join("; ")}` : message;
    throw new ApiError(response.status, typeof full === "string" ? full : JSON.stringify(full), details);
  }
  return data as T;
}

export const api = {
  // Auth
  login: (username: string, password: string) =>
    request<{ access_token: string; expires_at: string; username: string }>(
      "POST",
      "/auth/login",
      { username, password },
      undefined,
      false,
    ),
  me: () => request<{ username: string; demo_mode: boolean; environment: string }>("GET", "/auth/me"),
  health: () => request<{ status: string; demo_mode: boolean }>("GET", "/health", undefined, undefined, false),

  // Overview & alerts
  overview: () => request<Overview>("GET", "/overview"),
  alerts: (onlyOpen = false) => request<Alert[]>("GET", "/alerts", undefined, { only_open: onlyOpen }),
  acknowledgeAlert: (id: string) => request<Alert>("POST", `/alerts/${id}/acknowledge`),

  // Agents, tasks, resources
  agents: () => request<Agent[]>("GET", "/agents"),
  agent: (id: string) => request<Agent>("GET", `/agents/${id}`),
  agentRequests: (id: string) => request<AccessRequest[]>("GET", `/agents/${id}/requests`),
  registerAgent: (body: Record<string, unknown>) => request<Agent>("POST", "/agents", body),
  setAgentStatus: (id: string, status: string, reason: string) =>
    request<Agent>("PATCH", `/agents/${id}/status`, { status, reason }),
  tasks: (agentId?: string) => request<Task[]>("GET", "/tasks", undefined, { agent_id: agentId }),
  createTask: (body: Record<string, unknown>) => request<Task>("POST", "/tasks", body),
  setTaskStatus: (id: string, status: string) => request<Task>("PATCH", `/tasks/${id}/status`, { status }),
  resources: () => request<Resource[]>("GET", "/resources"),

  // Credentials
  credentials: (agentId?: string) => request<Credential[]>("GET", "/credentials", undefined, { agent_id: agentId }),
  issueCredential: (body: Record<string, unknown>) => request<CredentialIssued>("POST", "/credentials", body),
  revokeCredential: (id: string, reason: string) => request<Credential>("POST", `/credentials/${id}/revoke`, { reason }),
  introspect: (token: string) =>
    request<Record<string, unknown>>("POST", "/credentials/introspect", { token }, undefined, false),

  // Access
  requestAccess: (body: Record<string, unknown>) =>
    request<AccessDecision>("POST", "/access/request", body, undefined, false),
  accessRequests: (query: Query) => request<Page<AccessRequest>>("GET", "/access/requests", undefined, query),
  reviewRequest: (id: string, approve: boolean, note: string) =>
    request<AccessRequest>("POST", `/access/requests/${id}/review`, { approve, note }),

  // Risk
  evaluateRisk: (body: Record<string, unknown>) => request<RiskEvaluation>("POST", "/risk/evaluate", body),
  riskModel: () => request<RiskModel>("GET", "/risk/model"),

  // Audit
  audit: (query: Query) => request<Page<AuditRecord>>("GET", "/audit", undefined, query),
  auditEventTypes: () => request<string[]>("GET", "/audit/event-types"),
  verifyAudit: () => request<ChainVerification>("GET", "/audit/verify"),

  // Settings & demo
  settings: () => request<Settings>("GET", "/settings"),
  updateSettings: (body: Partial<Settings>) => request<Settings>("PUT", "/settings", body),
  scenarios: () => request<Scenario[]>("GET", "/demo/scenarios"),
  runScenario: (key: string) => request<ScenarioResult>("POST", `/demo/scenarios/${key}`),
  tamperAudit: () =>
    request<{ tampered_sequence: number; field: string; from: string; to: string }>("POST", "/demo/tamper"),
  resetDemo: () => request<{ status: string }>("POST", "/demo/reset"),
};
