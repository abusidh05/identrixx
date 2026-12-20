"use client";

// Module 5 – Tamper-evident audit log: search, filter, inspect and verify the SHA-256 chain.

import { Link2, RefreshCw, ScrollText, Search, ShieldAlert, ShieldCheck, Skull } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useToast } from "@/components/Toast";
import {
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
  Table,
  Td,
  Th,
  inputClass,
} from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatDateTime, shortHash, titleCase } from "@/lib/format";
import type { AuditRecord, ChainVerification } from "@/types";

const PAGE = 25;

function VerificationResult({ result }: { result: ChainVerification }) {
  return (
    <div className={result.valid ? "rounded-xl border border-emerald-200 bg-emerald-50 p-4" : "rounded-xl border border-red-200 bg-red-50 p-4"}>
      <div className="flex items-center gap-2">
        {result.valid ? <ShieldCheck className="h-5 w-5 text-emerald-600" /> : <ShieldAlert className="h-5 w-5 text-red-600" />}
        <p className={result.valid ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>
          {result.valid
            ? `Chain intact – all ${result.records_checked} records verified`
            : `Integrity failure – first broken record #${result.first_broken_sequence}`}
        </p>
      </div>
      <p className="mt-1 font-mono text-[11px] text-slate-500">
        head {result.head_hash ?? "—"} · verified {formatDateTime(result.verified_at)}
      </p>
      {!result.valid && (
        <ul className="mt-3 space-y-1 text-xs text-red-800">
          {result.issues.slice(0, 6).map((i, n) => (
            <li key={n}>
              #{i.sequence}: {i.problem}
            </li>
          ))}
          {result.issues.length > 6 && <li>…and {result.issues.length - 6} more (every later link is affected)</li>}
        </ul>
      )}
    </div>
  );
}

export default function AuditPage() {
  const [filters, setFilters] = useState({ search: "", event_type: "", decision: "", agent_code: "" });
  const [applied, setApplied] = useState(filters);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AuditRecord | null>(null);
  const [verification, setVerification] = useState<ChainVerification | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [tamperOpen, setTamperOpen] = useState(false);
  const toast = useToast();

  const page = useApi(() => api.audit({ ...applied, limit: PAGE, offset }), [applied, offset]);
  const eventTypes = useApi(() => api.auditEventTypes(), []);

  const verify = async () => {
    setVerifying(true);
    try {
      setVerification(await api.verifyAudit());
    } catch (err) {
      toast(err instanceof Error ? err.message : "Verification failed", "error");
    } finally {
      setVerifying(false);
    }
  };

  const tamper = async () => {
    try {
      const res = await api.tamperAudit();
      toast(`Record #${res.tampered_sequence}: ${res.field} changed ${res.from} → ${res.to} directly in the database`, "info");
      setTamperOpen(false);
      void page.reload();
      await verify();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Tamper simulation failed", "error");
    }
  };

  const apply = (e: FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setApplied(filters);
  };

  return (
    <>
      <PageHeader
        title="Audit logs"
        description="Every authentication and authorisation event is appended to a SHA-256 hash chain. Each record stores the previous record's hash, so any edit, deletion or re-ordering is detectable."
        icon={<ScrollText className="h-5 w-5" />}
        actions={
          <>
            <Button variant="secondary" icon={<Skull className="h-4 w-4" />} onClick={() => setTamperOpen(true)}>
              Simulate tampering
            </Button>
            <Button icon={<Link2 className="h-4 w-4" />} loading={verifying} onClick={() => void verify()}>
              Verify chain integrity
            </Button>
          </>
        }
      />

      {verification && (
        <div className="mb-6">
          <VerificationResult result={verification} />
        </div>
      )}

      <Card>
        <form onSubmit={apply} className="mb-4 grid gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className={`${inputClass} pl-9`} placeholder="Search action, actor, resource or hash" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
          </div>
          <select className={inputClass} value={filters.event_type} onChange={(e) => setFilters({ ...filters, event_type: e.target.value })}>
            <option value="">All event types</option>
            {eventTypes.data?.map((t) => (
              <option key={t} value={t}>
                {titleCase(t)}
              </option>
            ))}
          </select>
          <select className={inputClass} value={filters.decision} onChange={(e) => setFilters({ ...filters, decision: e.target.value })}>
            <option value="">Any decision</option>
            {["ALLOW", "RESTRICT", "ESCALATE", "BLOCK"].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <input className={inputClass} placeholder="Agent code" value={filters.agent_code} onChange={(e) => setFilters({ ...filters, agent_code: e.target.value.toUpperCase() })} />
          <Button type="submit" variant="secondary" icon={<RefreshCw className="h-4 w-4" />}>
            Apply
          </Button>
        </form>

        <ErrorBanner message={page.error} onRetry={() => void page.reload()} />
        {page.loading && !page.data ? (
          <Loading />
        ) : !page.data?.items.length ? (
          <EmptyState title="No audit records match" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>Time</Th>
                  <Th>Event</Th>
                  <Th>Actor</Th>
                  <Th>Action</Th>
                  <Th>Risk / decision</Th>
                  <Th>Record hash</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {page.data.items.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelected(r)}>
                    <Td className="font-mono text-xs text-slate-500">{r.sequence}</Td>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(r.timestamp)}</Td>
                    <Td className="whitespace-nowrap text-xs font-medium">{titleCase(r.event_type)}</Td>
                    <Td className="whitespace-nowrap text-xs">{r.actor}</Td>
                    <Td className="max-w-[16rem] truncate text-xs">{r.action}</Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        {r.risk_score !== null && <RiskScore score={r.risk_score} />}
                        {r.decision && <DecisionBadge decision={r.decision} />}
                      </div>
                    </Td>
                    <Td className="font-mono text-[11px] text-slate-500">
                      <span title={`prev ${r.prev_hash}`}>{shortHash(r.record_hash, 14)}</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                {offset + 1}–{Math.min(offset + PAGE, page.data.total)} of {page.data.total} records
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                  Newer
                </Button>
                <Button size="sm" variant="secondary" disabled={offset + PAGE >= page.data.total} onClick={() => setOffset(offset + PAGE)}>
                  Older
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Modal open={selected !== null} onClose={() => setSelected(null)} title={selected ? `Audit record #${selected.sequence}` : ""} wide>
        {selected && (
          <div className="space-y-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Event</dt>
                <dd className="font-medium">{titleCase(selected.event_type)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Timestamp (UTC)</dt>
                <dd>{selected.timestamp}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Actor</dt>
                <dd>{selected.actor}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Agent</dt>
                <dd>{selected.agent_code ?? "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Action</dt>
                <dd>{selected.action}</dd>
              </div>
            </dl>
            <Field label="Previous record hash">
              <p className="break-all rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-600">{selected.prev_hash}</p>
            </Field>
            <Field label="This record's SHA-256 hash">
              <p className="break-all rounded-lg bg-emerald-50 p-2 font-mono text-[11px] text-emerald-800">{selected.record_hash}</p>
            </Field>
            <Field label="Details">
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{JSON.stringify(selected.details, null, 2)}</pre>
            </Field>
          </div>
        )}
      </Modal>

      <Modal open={tamperOpen} onClose={() => setTamperOpen(false)} title="Simulate an attacker editing the database">
        <div className="space-y-4 text-sm text-slate-600">
          <p>
            This changes the stored <b>decision</b> of one access-decision record directly in the database, without recomputing its hash –
            exactly what an insider with database access might try. Verification will then pinpoint the altered record.
          </p>
          <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Demo mode only. The chain stays broken until you reset the demo data in System Settings.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTamperOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void tamper()}>
              Tamper with a record
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
