"use client";

// Module 1 – Agent identity management: register, view, suspend agents; manage their tasks.

import { Bot, FingerprintPattern, Plus, Search } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { useToast } from "@/components/Toast";
import {
  Badge,
  Button,
  Card,
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  Field,
  Loading,
  Modal,
  PageHeader,
  RiskScore,
  SimulatedBadge,
  StatusBadge,
  inputClass,
} from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatDateTime, hourLabel, relativeTime } from "@/lib/format";
import type { Agent, Department, Resource } from "@/types";

const DEPARTMENTS: Department[] = ["FINANCE", "HR", "IT", "OPERATIONS"];
const ACTIONS = ["read", "write", "export", "delete"] as const;
const DEPT_TONE = { FINANCE: "blue", HR: "violet", IT: "slate", OPERATIONS: "amber" } as const;

function ScopePicker({
  resources,
  value,
  onChange,
  allowed,
}: {
  resources: Resource[];
  value: string[];
  onChange: (next: string[]) => void;
  allowed?: string[];
}) {
  const toggle = (scope: string) =>
    onChange(value.includes(scope) ? value.filter((s) => s !== scope) : [...value, scope]);
  return (
    <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
      {resources.map((r) => {
        const scopes = ACTIONS.map((a) => `${r.name}:${a}`).filter((s) => !allowed || allowed.includes(s));
        if (!scopes.length) return null;
        return (
          <div key={r.name} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="w-full font-mono text-xs text-slate-700 sm:w-72">
              {r.name} <span className="text-slate-400">({r.sensitivity})</span>
            </span>
            {scopes.map((scope) => (
              <label key={scope} className="flex items-center gap-1 text-xs text-slate-600">
                <input type="checkbox" checked={value.includes(scope)} onChange={() => toggle(scope)} className="accent-emerald-600" />
                {scope.split(":")[1]}
              </label>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function RegisterAgentModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const resources = useApi(() => api.resources(), []);
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    department: "FINANCE" as Department,
    owner_name: "",
    owner_email: "",
    purpose: "",
    baseline_start_hour: 8,
    baseline_end_hour: 20,
    baseline_max_requests_per_10min: 10,
  });
  const [scopes, setScopes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const agent = await api.registerAgent({ ...form, allowed_scopes: scopes });
      toast(`Registered ${agent.agent_code} – ${agent.name}`);
      onCreated();
      onClose();
      setScopes([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setPending(false);
    }
  };

  const set = (key: keyof typeof form, value: string | number) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Modal open={open} onClose={onClose} title="Register a new AI agent" wide>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBanner message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Agent name">
            <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required minLength={3} placeholder="Expense Audit Agent" />
          </Field>
          <Field label="Department">
            <select className={inputClass} value={form.department} onChange={(e) => set("department", e.target.value)}>
              {DEPARTMENTS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Field>
          <Field label="Accountable owner">
            <input className={inputClass} value={form.owner_name} onChange={(e) => set("owner_name", e.target.value)} required minLength={2} />
          </Field>
          <Field label="Owner email">
            <input className={inputClass} type="email" value={form.owner_email} onChange={(e) => set("owner_email", e.target.value)} required />
          </Field>
        </div>
        <Field label="Declared purpose" hint="What is this agent allowed to do, and why? Bound into its identity fingerprint.">
          <textarea className={inputClass} rows={2} value={form.purpose} onChange={(e) => set("purpose", e.target.value)} required minLength={10} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Usual start hour">
            <input className={inputClass} type="number" min={0} max={23} value={form.baseline_start_hour} onChange={(e) => set("baseline_start_hour", Number(e.target.value))} />
          </Field>
          <Field label="Usual end hour">
            <input className={inputClass} type="number" min={0} max={23} value={form.baseline_end_hour} onChange={(e) => set("baseline_end_hour", Number(e.target.value))} />
          </Field>
          <Field label="Normal max requests / 10 min">
            <input className={inputClass} type="number" min={1} value={form.baseline_max_requests_per_10min} onChange={(e) => set("baseline_max_requests_per_10min", Number(e.target.value))} />
          </Field>
        </div>
        <Field label={`Authorised scopes (${scopes.length} selected)`} hint="Least privilege: grant only what the purpose requires.">
          {resources.data ? <ScopePicker resources={resources.data} value={scopes} onChange={setScopes} /> : <Loading />}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={pending} disabled={!scopes.length}>
            Register agent
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AgentDetail({ agent, onChanged }: { agent: Agent; onChanged: () => void }) {
  const tasks = useApi(() => api.tasks(agent.id), [agent.id]);
  const requests = useApi(() => api.agentRequests(agent.id), [agent.id]);
  const resources = useApi(() => api.resources(), []);
  const toast = useToast();
  const [taskForm, setTaskForm] = useState({ title: "", duration_minutes: 60 });
  const [taskScopes, setTaskScopes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const changeStatus = async (status: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.setAgentStatus(agent.id, status, `Changed from dashboard to ${status}`);
      toast(`${agent.agent_code} is now ${status}`);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const createTask = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.createTask({ agent_id: agent.id, title: taskForm.title, allowed_scopes: taskScopes, duration_minutes: taskForm.duration_minutes });
      toast("Task created");
      setTaskForm({ title: "", duration_minutes: 60 });
      setTaskScopes([]);
      void tasks.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Task creation failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={agent.status} />
        <Badge tone={DEPT_TONE[agent.department]}>{agent.department}</Badge>
        {agent.is_simulated && <SimulatedBadge />}
        <div className="ml-auto flex gap-2">
          {agent.status === "ACTIVE" ? (
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void changeStatus("SUSPENDED")}>
              Suspend (revokes credentials)
            </Button>
          ) : agent.status === "SUSPENDED" ? (
            <Button size="sm" loading={busy} onClick={() => void changeStatus("ACTIVE")}>
              Reactivate
            </Button>
          ) : null}
          {agent.status !== "DECOMMISSIONED" && (
            <Button size="sm" variant="danger" loading={busy} onClick={() => void changeStatus("DECOMMISSIONED")}>
              Decommission
            </Button>
          )}
        </div>
      </div>

      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-slate-500">Agent ID</dt>
          <dd className="font-mono text-xs text-slate-800">{agent.id}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Owner</dt>
          <dd className="text-slate-800">
            {agent.owner_name} · {agent.owner_email}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <FingerprintPattern className="h-3.5 w-3.5" /> Identity fingerprint (SHA-256)
          </dt>
          <dd className="break-all font-mono text-xs text-slate-800">{agent.identity_fingerprint}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-slate-500">Purpose</dt>
          <dd className="text-slate-800">{agent.purpose}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Behavioural baseline</dt>
          <dd className="text-slate-800">
            {hourLabel(agent.baseline_start_hour)}–{hourLabel(agent.baseline_end_hour)} · ≤ {agent.baseline_max_requests_per_10min} req / 10 min
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Registered / last seen</dt>
          <dd className="text-slate-800">
            {formatDateTime(agent.created_at)} · {relativeTime(agent.last_seen_at)}
          </dd>
        </div>
      </dl>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Authorised scopes</p>
        <div className="flex flex-wrap gap-1.5">
          {agent.allowed_scopes.map((s) => (
            <span key={s} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {s}
            </span>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tasks</p>
        {tasks.loading && !tasks.data ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {tasks.data?.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div>
                  <p className="font-medium text-slate-800">{t.title}</p>
                  <p className="text-xs text-slate-500">
                    {t.allowed_scopes.length} scopes · valid until {formatDateTime(t.valid_until)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={t.status} />
                  {t.status === "ACTIVE" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await api.setTaskStatus(t.id, "COMPLETED");
                        void tasks.reload();
                      }}
                    >
                      Complete
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {agent.status === "ACTIVE" && resources.data && (
          <form onSubmit={createTask} className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-800">Create a task (time-boxed, scoped work assignment)</p>
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <input className={inputClass} placeholder="Task title" value={taskForm.title} onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))} required minLength={3} />
              <input
                className={inputClass}
                type="number"
                min={5}
                value={taskForm.duration_minutes}
                onChange={(e) => setTaskForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
                title="Duration in minutes"
              />
            </div>
            <ScopePicker resources={resources.data} value={taskScopes} onChange={setTaskScopes} allowed={agent.allowed_scopes} />
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={busy} disabled={!taskScopes.length}>
                Create task
              </Button>
            </div>
          </form>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent access requests</p>
        {requests.data?.length ? (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {requests.data.slice(0, 8).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                <span className="font-mono text-xs text-slate-700">
                  {r.resource}:{r.action}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">{relativeTime(r.created_at)}</span>
                  <RiskScore score={r.risk_score} />
                  <DecisionBadge decision={r.decision} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No requests yet" />
        )}
      </div>
    </div>
  );
}

export default function AgentsPage() {
  const agents = useApi(() => api.agents(), []);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [selected, setSelected] = useState<Agent | null>(null);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");

  const filtered = useMemo(
    () =>
      (agents.data ?? []).filter(
        (a) =>
          (!department || a.department === department) &&
          `${a.agent_code} ${a.name} ${a.owner_name}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [agents.data, query, department],
  );

  const refresh = async () => {
    await agents.reload();
    if (selected) {
      const updated = await api.agent(selected.id);
      setSelected(updated);
    }
  };

  return (
    <>
      <PageHeader
        title="Agent management"
        description="Every AI agent has a unique, verifiable identity bound to an accountable owner, a declared purpose and an authorised scope."
        icon={<Bot className="h-5 w-5" />}
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setRegisterOpen(true)}>
            Register agent
          </Button>
        }
      />
      <ErrorBanner message={agents.error} onRetry={() => void agents.reload()} />

      <Card>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className={`${inputClass} pl-9`} placeholder="Search by code, name or owner" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className={`${inputClass} sm:w-48`} value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">All departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>

        {agents.loading && !agents.data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <EmptyState title="No agents match" description="Register an agent or reset the demo data in Settings." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((a) => (
              <button
                key={a.id}
                onClick={() => setSelected(a)}
                className="rounded-xl border border-slate-200 p-4 text-left transition hover:border-brand-500 hover:shadow-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-500">{a.agent_code}</span>
                  <StatusBadge status={a.status} />
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{a.name}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.purpose}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone={DEPT_TONE[a.department]}>{a.department}</Badge>
                  {a.is_simulated && <SimulatedBadge />}
                  <Badge>{a.allowed_scopes.length} scopes</Badge>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Owner: {a.owner_name} · last seen {relativeTime(a.last_seen_at)}
                </p>
              </button>
            ))}
          </div>
        )}
      </Card>

      <RegisterAgentModal open={registerOpen} onClose={() => setRegisterOpen(false)} onCreated={() => void agents.reload()} />
      <Modal open={selected !== null} onClose={() => setSelected(null)} title={selected ? `${selected.agent_code} · ${selected.name}` : ""} wide>
        {selected && <AgentDetail key={selected.id + selected.status} agent={selected} onChanged={() => void refresh()} />}
      </Modal>
    </>
  );
}
