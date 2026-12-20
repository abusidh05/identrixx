"use client";

// Module 2 – Short-lived, task-bound credentials: issue, inspect, revoke, introspect.

import { Copy, KeyRound, Play, Search, ShieldX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { useToast } from "@/components/Toast";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Loading,
  Modal,
  PageHeader,
  StatusBadge,
  Table,
  Td,
  Th,
  cx,
  inputClass,
} from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatDateTime, relativeTime } from "@/lib/format";
import { saveSimulatorHandoff } from "@/lib/session";
import type { Credential, CredentialIssued, CredentialStatus } from "@/types";

const FILTERS: ("ALL" | CredentialStatus)[] = ["ALL", "ACTIVE", "EXPIRED", "REVOKED", "EXHAUSTED"];

function IssueForm({ onIssued }: { onIssued: (issued: CredentialIssued) => void }) {
  const agents = useApi(() => api.agents(), []);
  const [agentId, setAgentId] = useState("");
  const tasks = useApi(() => (agentId ? api.tasks(agentId) : Promise.resolve([])), [agentId]);
  const [taskId, setTaskId] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [ttl, setTtl] = useState(15);
  const [maxUses, setMaxUses] = useState(10);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const activeAgents = (agents.data ?? []).filter((a) => a.status === "ACTIVE");
  const activeTasks = (tasks.data ?? []).filter((t) => t.status === "ACTIVE" && new Date(t.valid_until) > new Date());
  const task = activeTasks.find((t) => t.id === taskId);

  useEffect(() => {
    if (!agentId && activeAgents.length) setAgentId(activeAgents[0].id);
  }, [agentId, activeAgents]);
  useEffect(() => {
    setTaskId(activeTasks[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks.data]);
  useEffect(() => setScopes(task ? [task.allowed_scopes[0]] : []), [task]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      onIssued(await api.issueCredential({ agent_id: agentId, task_id: taskId, scopes, ttl_minutes: ttl, max_uses: maxUses }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Issue failed");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBanner message={error} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Agent">
          <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)} required>
            {activeAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.agent_code} – {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Task (credential is bound to it)">
          <select className={inputClass} value={taskId} onChange={(e) => setTaskId(e.target.value)} required>
            {activeTasks.length === 0 && <option value="">No active task – create one in Agent Management</option>}
            {activeTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {task && (
        <Field label="Scopes (subset of the task's scopes)">
          <div className="flex flex-wrap gap-2">
            {task.allowed_scopes.map((s) => (
              <label
                key={s}
                className={cx(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs",
                  scopes.includes(s) ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600",
                )}
              >
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={scopes.includes(s)}
                  onChange={() => setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))}
                />
                {s}
              </label>
            ))}
          </div>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Lifetime (minutes)" hint="1–120; never outlives the task">
          <input className={inputClass} type="number" min={1} max={120} value={ttl} onChange={(e) => setTtl(Number(e.target.value))} />
        </Field>
        <Field label="Maximum uses" hint="Limits replay of the same token">
          <input className={inputClass} type="number" min={1} max={10000} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" className="w-full" loading={pending} disabled={!taskId || !scopes.length} icon={<KeyRound className="h-4 w-4" />}>
            Issue credential
          </Button>
        </div>
      </div>
    </form>
  );
}

function IntrospectTool() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const check = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setResult(await api.introspect(token.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed");
    }
  };
  return (
    <form onSubmit={check} className="space-y-3">
      <ErrorBanner message={error} />
      <textarea className={`${inputClass} font-mono text-xs`} rows={3} placeholder="Paste a credential to check whether it is currently usable" value={token} onChange={(e) => setToken(e.target.value)} />
      <Button type="submit" variant="blue" size="sm" icon={<Search className="h-4 w-4" />} disabled={token.trim().length < 10}>
        Introspect
      </Button>
      {result && (
        <pre className={cx("overflow-x-auto rounded-lg p-3 text-xs", result.active ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </form>
  );
}

export default function CredentialsPage() {
  const credentials = useApi(() => api.credentials(), []);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [visible, setVisible] = useState(20);
  const [issued, setIssued] = useState<CredentialIssued | null>(null);
  const [revoking, setRevoking] = useState<Credential | null>(null);
  const [reason, setReason] = useState("Revoked by administrator");
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const rows = useMemo(
    () => (credentials.data ?? []).filter((c) => filter === "ALL" || c.status === filter),
    [credentials.data, filter],
  );

  const revoke = async () => {
    if (!revoking) return;
    setRevokeError(null);
    try {
      await api.revokeCredential(revoking.id, reason);
      toast("Credential revoked – it is rejected on its next use");
      setRevoking(null);
      void credentials.reload();
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : "Revoke failed");
    }
  };

  const copyToken = async () => {
    if (!issued) return;
    await navigator.clipboard.writeText(issued.token);
    toast("Token copied to clipboard", "info");
  };

  const useInSimulator = () => {
    if (!issued) return;
    saveSimulatorHandoff({ agentId: issued.credential.agent_id, token: issued.token, scope: issued.credential.scopes[0] });
    router.push("/dashboard/decisions#simulator");
  };

  return (
    <>
      <PageHeader
        title="Credential management"
        description="Temporary credentials are signed with HMAC-SHA256, bound to one agent, one task and explicit scopes, and expire automatically. Only their SHA-256 hash is stored."
        icon={<KeyRound className="h-5 w-5" />}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Issue a short-lived credential" className="lg:col-span-2">
          <IssueForm
            onIssued={(res) => {
              setIssued(res);
              void credentials.reload();
            }}
          />
        </Card>
        <Card title="Token introspection" subtitle="The check an agent or gateway runs before use">
          <IntrospectTool />
        </Card>
      </div>

      <Card
        className="mt-6"
        title="Issued credentials"
        actions={
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => {
                  setFilter(f);
                  setVisible(20);
                }}
                className={cx(
                  "rounded-lg px-2.5 py-1 text-xs font-medium",
                  filter === f ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {f}
              </button>
            ))}
          </div>
        }
      >
        <ErrorBanner message={credentials.error} onRetry={() => void credentials.reload()} />
        {credentials.loading && !credentials.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <EmptyState title="No credentials in this state" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Credential</Th>
                <Th>Agent / task</Th>
                <Th>Scopes</Th>
                <Th>Expires</Th>
                <Th>Uses</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.slice(0, visible).map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <Td>
                    <p className="font-mono text-xs text-slate-800">jti {c.jti.slice(0, 12)}…</p>
                    <p className="font-mono text-[11px] text-slate-400">sha256 {c.token_fingerprint}…</p>
                  </Td>
                  <Td>
                    <p className="font-medium text-slate-800">{c.agent_code}</p>
                    <p className="text-xs text-slate-500">{c.task_title}</p>
                  </Td>
                  <Td>
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {c.scopes.slice(0, 3).map((s) => (
                        <span key={s} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {s}
                        </span>
                      ))}
                      {c.scopes.length > 3 && <span className="text-xs text-slate-400">+{c.scopes.length - 3}</span>}
                    </div>
                  </Td>
                  <Td>
                    <p className="text-xs text-slate-700">{relativeTime(c.expires_at)}</p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(c.expires_at)}</p>
                  </Td>
                  <Td className="tabular-nums">
                    {c.use_count}/{c.max_uses}
                  </Td>
                  <Td>
                    <StatusBadge status={c.status} />
                    {c.revoke_reason && <p className="mt-1 max-w-[12rem] text-[11px] text-slate-500">{c.revoke_reason}</p>}
                  </Td>
                  <Td>
                    {c.status === "ACTIVE" && (
                      <Button size="sm" variant="ghost" className="text-red-600" icon={<ShieldX className="h-3.5 w-3.5" />} onClick={() => setRevoking(c)}>
                        Revoke
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {rows.length > visible && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {visible} of {rows.length}
            </span>
            <Button size="sm" variant="secondary" onClick={() => setVisible((v) => v + 20)}>
              Show more
            </Button>
          </div>
        )}
      </Card>

      <Modal open={issued !== null} onClose={() => setIssued(null)} title="Credential issued">
        {issued && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              This token is shown <b>once</b>. IDENTRIX stores only its SHA-256 hash. It expires {relativeTime(issued.credential.expires_at)} and allows{" "}
              {issued.credential.max_uses} uses.
            </p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">{issued.token}</pre>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => void copyToken()}>
                Copy token
              </Button>
              <Button variant="blue" icon={<Play className="h-4 w-4" />} onClick={useInSimulator}>
                Use in access simulator
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={revoking !== null} onClose={() => setRevoking(null)} title="Revoke credential">
        <div className="space-y-4">
          <ErrorBanner message={revokeError} />
          <p className="text-sm text-slate-600">
            The credential for <b>{revoking?.agent_code}</b> will be rejected on its next use. This cannot be undone.
          </p>
          <Field label="Reason (recorded in the audit log)">
            <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRevoking(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void revoke()} disabled={reason.trim().length < 3}>
              Revoke credential
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
