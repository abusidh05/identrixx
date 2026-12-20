// Types mirror the FastAPI response schemas in backend/app/schemas/models.py.

export type Decision = "ALLOW" | "RESTRICT" | "ESCALATE" | "BLOCK";
export type Department = "FINANCE" | "HR" | "IT" | "OPERATIONS";
export type Action = "read" | "write" | "export" | "delete";

export interface Agent {
  id: string;
  agent_code: string;
  name: string;
  department: Department;
  owner_name: string;
  owner_email: string;
  purpose: string;
  allowed_scopes: string[];
  status: "ACTIVE" | "SUSPENDED" | "DECOMMISSIONED";
  baseline_start_hour: number;
  baseline_end_hour: number;
  baseline_max_requests_per_10min: number;
  identity_fingerprint: string;
  is_simulated: boolean;
  created_at: string;
  last_seen_at: string | null;
}

export interface Task {
  id: string;
  agent_id: string;
  title: string;
  description: string;
  allowed_scopes: string[];
  valid_from: string;
  valid_until: string;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  created_at: string;
}

export interface Resource {
  id: number;
  name: string;
  display_name: string;
  department: string;
  sensitivity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
}

export type CredentialStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "EXHAUSTED";

export interface Credential {
  id: string;
  jti: string;
  agent_id: string;
  agent_code: string;
  task_id: string;
  task_title: string;
  scopes: string[];
  issued_at: string;
  expires_at: string;
  max_uses: number;
  use_count: number;
  last_used_at: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  status: CredentialStatus;
  token_fingerprint: string;
}

export interface CredentialIssued {
  credential: Credential;
  token: string;
}

export interface AuthCheck {
  check: string;
  passed: boolean;
  detail: string;
}

export interface RiskFactor {
  category: "sensitivity" | "behavior" | "injection";
  factor: string;
  points: number;
  detail: string;
}

export interface AccessRequest {
  id: string;
  created_at: string;
  claimed_agent_id: string;
  agent_id: string | null;
  agent_code: string | null;
  credential_id: string | null;
  task_id: string | null;
  resource: string;
  action: Action;
  prompt: string;
  authenticated: boolean;
  auth_checks: AuthCheck[];
  failure_reason: string | null;
  risk_score: number | null;
  sensitivity_score: number | null;
  behavior_score: number | null;
  injection_score: number | null;
  risk_factors: RiskFactor[];
  decision: Decision;
  access_granted: string;
  explanation: string;
  approval_status: "PENDING" | "APPROVED" | "DENIED" | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  is_simulated: boolean;
}

export interface AccessDecision {
  request: AccessRequest;
  credential_revoked: boolean;
  alerts_raised: number;
}

export interface Page<T> {
  total: number;
  items: T[];
}

export interface AuditRecord {
  id: number;
  sequence: number;
  timestamp: string;
  event_type: string;
  actor: string;
  agent_id: string | null;
  agent_code: string | null;
  action: string;
  resource: string | null;
  risk_score: number | null;
  decision: Decision | null;
  details: Record<string, unknown>;
  prev_hash: string;
  record_hash: string;
}

export interface ChainVerification {
  valid: boolean;
  records_checked: number;
  first_broken_sequence: number | null;
  issues: { sequence: number; record_id: number; problem: string }[];
  head_hash: string | null;
  verified_at: string | null;
}

export interface Alert {
  id: string;
  created_at: string;
  severity: "MEDIUM" | "HIGH" | "CRITICAL";
  title: string;
  message: string;
  agent_id: string | null;
  agent_code: string | null;
  access_request_id: string | null;
  acknowledged: boolean;
  acknowledged_at: string | null;
}

export interface Settings {
  restrict_threshold: number;
  escalate_threshold: number;
  block_threshold: number;
  injection_floor_enabled: boolean;
  injection_floor_score: number;
  credential_ttl_minutes: number;
  credential_max_uses: number;
  updated_at: string;
  updated_by: string;
}

export interface Overview {
  generated_at: string;
  agents_total: number;
  agents_active: number;
  active_credentials: number;
  authentication_requests: number;
  authentication_failures: number;
  decisions: Record<Decision, number>;
  pending_reviews: number;
  open_alerts: number;
  risk_distribution: { band: string; range: string; count: number }[];
  activity_24h: ({ hour: string } & Record<Decision, number>)[];
  recent_events: {
    sequence: number;
    timestamp: string;
    event_type: string;
    actor: string;
    agent_code: string | null;
    action: string;
    decision: Decision | null;
    risk_score: number | null;
  }[];
  audit_chain: { valid: boolean; records: number; head_hash: string | null };
  thresholds: { restrict: number; escalate: number; block: number };
}

export interface Scenario {
  key: string;
  title: string;
  description: string;
  department: Department;
  resource: string;
  action: Action;
  expected: Decision;
  credential_mode: string;
}

export interface ScenarioResult {
  scenario: string;
  title: string;
  expected: Decision;
  matched_expectation: boolean;
  credential_revoked: boolean;
  alerts_raised: number;
  request: AccessRequest;
}

export interface RiskEvaluation {
  total: number;
  sensitivity_score: number;
  behavior_score: number;
  injection_score: number;
  decision: Decision;
  explanation: string;
  floor_applied: boolean;
  factors: RiskFactor[];
  inputs: Record<string, unknown>;
}

export interface RiskModel {
  max_points: { sensitivity: number; behavior: number; injection: number };
  sensitivity_base: Record<string, number>;
  action_modifier: Record<string, number>;
  behavior_signals: Record<string, number | string>;
  injection_indicators: { label: string; points: number }[];
  thresholds: {
    restrict: number;
    escalate: number;
    block: number;
    injection_floor_enabled: boolean;
    injection_floor_score: number;
  };
}
