"use client";

// Access control decisions: pending escalations, live access simulator, decision history.

import { Ban, CircleCheck, Scale, Search, Send, ShieldCheck, UserCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { AccessRequestDetail } from "@/components/AccessDetails";
import { ScenarioPanel } from "@/components/ScenarioPanel";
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
  StatCard,
  Table,
  Td,
  Th,
  cx,
  inputClass,
} from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatDateTime, relativeTime } from "@/lib/format";
import { takeSimulatorHandoff } from "@/lib/session";
import type { AccessDecision, AccessRequest, Action, Decision } from "@/types";

const DECISIONS: Decision[] = ["ALLOW", "RESTRICT", "ESCALATE", "BLOCK"];

function Simulator({ onDone }: { onDone: () => void }) {
  const agents = useApi(() => api.agents(), []);
  const [form, setForm] = useState({
    agent_id: "",
    token: "",
    resource: "finance.invoices",
    action: "read" as Action,
    prompt: "Fetch open invoices for supplier SUP-1043.",
    request_hour: "",
    extra: 0,
  });
  const [result, setResult] = useState<AccessDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    // Pre-fill from a credential issued on the Credentials page.
    const handoff = takeSimulatorHandoff();
    if (handoff) {
      const [resource, action] = handoff.scope.split(":");
      setForm((f) => ({ ...f, agent_id: handoff.agentId, token: handoff.token, resource, action: action as Action }));
    }
  }, []);
  useEffect(() => {
    if (!form.agent_id && agents.data?.length) setForm((f) => ({ ...f, agent_id: agents.data![0].id }));
  }, [agents.data, form.agent_id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const simulation =
        form.request_hour !== "" || form.extra > 0
          ? { request_hour: form.request_hour === "" ? null : Number(form.request_hour), extra_recent_requests: form.extra }
          : undefined;
      setResult(
        await api.requestAccess({
          agent_id: form.agent_id,
          token: form.token.trim(),
          resource: form.resource.trim(),
          action: form.action,
          prompt: form.prompt,
          simulation,
        }),
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setPending(false);
    }
  };

  return (
    <Card
      title={
        <span id="simulator" className="flex items-center gap-2">
          <Send className="h-4 w-4 text-blue-600" /> Access request simulator
        </span>
      }
      subtitle="Calls the same agent-facing endpoint (POST /api/access/request) a real agent integration would. Issue a credential on the Credentials page first."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submit} className="space-y-4">
          <ErrorBanner message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Presenting agent">
              <select className={inputClass} value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                {agents.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agent_code} – {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Action">
              <select className={inputClass} value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value as Action })}>
                {["read", "write", "export", "delete"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Resource">
            <input className={`${inputClass} font-mono`} value={form.resource} onChange={(e) => setForm({ ...form, resource: e.target.value })} required />
          </Field>
          <Field label="Credential (bearer token)">
            <textarea className={`${inputClass} font-mono text-[11px]`} rows={3} value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} placeholder="eyJhbGciOiJIUzI1NiIs…" required />
          </Field>
          <Field label="Agent prompt / instruction">
            <textarea className={`${inputClass} font-mono text-xs`} rows={3} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Simulated hour (demo, optional)">
              <input className={inputClass} type="number" min={0} max={23} placeholder="current time" value={form.request_hour} onChange={(e) => setForm({ ...form, request_hour: e.target.value })} />
            </Field>
            <Field label="Simulated extra recent requests">
              <input className={inputClass} type="number" min={0} max={500} value={form.extra} onChange={(e) => setForm({ ...form, extra: Number(e.target.value) })} />
            </Field>
          </div>
          <Button type="submit" variant="blue" loading={pending} icon={<Send className="h-4 w-4" />} disabled={form.token.trim().length < 10}>
            Send access request
          </Button>
        </form>
        <div className="rounded-xl border border-slate-200 p-4">
          {result ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {result.credential_revoked && <Badge tone="red">Credential revoked</Badge>}
                {result.alerts_raised > 0 && <Badge tone="amber">{result.alerts_raised} alert(s) raised</Badge>}
              </div>
              <AccessRequestDetail request={result.request} compact />
            </div>
          ) : (
            <EmptyState title="No request sent yet" description="The full authentication trail and risk breakdown will appear here." />
          )}
        </div>
      </div>
    </Card>
  );
}

function PendingReviews({ onChanged }: { onChanged: () => void }) {
  const pending = useApi(() => api.accessRequests({ pending_only: true, limit: 20 }), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const review = async (r: AccessRequest, approve: boolean) => {
    setBusy(r.id);
    try {
      await api.reviewRequest(r.id, approve, approve ? "Approved from dashboard" : "Denied from dashboard");
      toast(`${approve ? "Approved" : "Denied"} ${r.agent_code} ${r.action} on ${r.resource}`);
      void pending.reload();
      onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Review failed", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Escalations awaiting human approval" subtitle="ESCALATE decisions release no data until an administrator approves them.">
      {pending.loading && !pending.data ? (
        <Loading />
      ) : !pending.data?.items.length ? (
        <EmptyState title="Nothing waiting for review" />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {pending.data.items.map((r) => (
            <li key={r.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {r.agent_code} · <span className="font-mono text-xs">{r.resource}:{r.action}</span>
                </p>
                <span className="text-xs text-slate-500">{relativeTime(r.created_at)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{r.explanation}</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" loading={busy === r.id} onClick={() => void review(r, true)} icon={<CircleCheck className="h-3.5 w-3.5" />}>
                  Approve
                </Button>
                <Button size="sm" variant="danger" loading={busy === r.id} onClick={() => void review(r, false)} icon={<Ban className="h-3.5 w-3.5" />}>
                  Deny
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function DecisionsPage() {
  const [decision, setDecision] = useState<Decision | "">("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState<AccessRequest | null>(null);
  const [version, setVersion] = useState(0);
  const overview = useApi(() => api.overview(), [version]);
  const history = useApi(() => api.accessRequests({ decision: decision || undefined, search: term || undefined, limit: 40 }), [decision, term, version]);
  const bump = () => setVersion((v) => v + 1);

  const d = overview.data?.decisions;

  return (
    <>
      <PageHeader
        title="Access control decisions"
        description="ALLOW grants full scoped access, RESTRICT returns read-only masked data, ESCALATE waits for human approval, and BLOCK denies, revokes the credential and raises an alert."
        icon={<Scale className="h-5 w-5" />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Allow" value={d?.ALLOW ?? "—"} icon={<CircleCheck className="h-4 w-4" />} tone="green" hint="Full access within scope" />
        <StatCard label="Restrict" value={d?.RESTRICT ?? "—"} icon={<ShieldCheck className="h-4 w-4" />} tone="blue" hint="Read-only, masked" />
        <StatCard label="Escalate" value={d?.ESCALATE ?? "—"} icon={<UserCheck className="h-4 w-4" />} tone="amber" hint="Human approval" />
        <StatCard label="Block" value={d?.BLOCK ?? "—"} icon={<Ban className="h-4 w-4" />} tone="red" hint="Denied + revoked" />
      </div>

      <div className="mt-6">
        <PendingReviews key={version} onChanged={bump} />
      </div>

      <div className="mt-6">
        <Simulator onDone={bump} />
      </div>

      <div className="mt-6">
        <ScenarioPanel onRan={bump} />
      </div>

      <Card
        className="mt-6"
        title="Decision history"
        actions={
          <div className="flex flex-wrap gap-1">
            {(["", ...DECISIONS] as const).map((x) => (
              <button
                key={x || "all"}
                onClick={() => setDecision(x)}
                className={cx("rounded-lg px-2.5 py-1 text-xs font-medium", decision === x ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
              >
                {x || "ALL"}
              </button>
            ))}
          </div>
        }
      >
        <form
          className="mb-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(search);
          }}
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className={`${inputClass} pl-9`} placeholder="Search resource, agent or explanation" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <ErrorBanner message={history.error} onRetry={() => void history.reload()} />
        {history.loading && !history.data ? (
          <Loading />
        ) : !history.data?.items.length ? (
          <EmptyState title="No decisions match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Time</Th>
                <Th>Agent</Th>
                <Th>Request</Th>
                <Th>Risk</Th>
                <Th>Decision</Th>
                <Th>Access granted</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.data.items.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelected(r)}>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</Td>
                  <Td className="font-medium">{r.agent_code ?? "unknown"}</Td>
                  <Td className="font-mono text-xs">
                    {r.resource}:{r.action}
                  </Td>
                  <Td>
                    <RiskScore score={r.risk_score} />
                  </Td>
                  <Td>
                    <DecisionBadge decision={r.decision} />
                  </Td>
                  <Td className="text-xs">
                    {r.access_granted.replace(/_/g, " ")}
                    {r.approval_status && <span className="ml-1 text-slate-400">({r.approval_status.toLowerCase()})</span>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal open={selected !== null} onClose={() => setSelected(null)} title="Access request details" wide>
        {selected && <AccessRequestDetail request={selected} />}
      </Modal>
    </>
  );
}
