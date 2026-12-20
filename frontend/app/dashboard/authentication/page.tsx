"use client";

// Module 3 – Continuous authentication monitoring.

import { Activity, ChevronRight, CircleCheck, CircleX, ShieldAlert } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { AuthChecks } from "@/components/AccessDetails";
import { HorizontalBars } from "@/components/Charts";
import {
  Badge,
  Button,
  Card,
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  Loading,
  PageHeader,
  StatCard,
  Table,
  Td,
  Th,
  cx,
} from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatDateTime, titleCase } from "@/lib/format";

type Filter = "all" | "passed" | "failed";
const PAGE = 25;

export default function AuthenticationPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);

  const page = useApi(
    () =>
      api.accessRequests({
        authenticated: filter === "all" ? undefined : filter === "passed",
        limit: PAGE,
        offset,
      }),
    [filter, offset],
  );
  // A larger sample for the summary statistics.
  const sample = useApi(() => api.accessRequests({ limit: 200 }), []);

  const stats = useMemo(() => {
    const items = sample.data?.items ?? [];
    const failed = items.filter((r) => !r.authenticated);
    const byCheck = new Map<string, number>();
    for (const r of failed) {
      const check = r.auth_checks[r.auth_checks.length - 1]?.check ?? "unknown";
      byCheck.set(check, (byCheck.get(check) ?? 0) + 1);
    }
    return {
      total: sample.data?.total ?? 0,
      sampled: items.length,
      passed: items.length - failed.length,
      failed: failed.length,
      reasons: [...byCheck.entries()].map(([label, value]) => ({ label: titleCase(label), value })).sort((a, b) => b.value - a.value),
    };
  }, [sample.data]);

  return (
    <>
      <PageHeader
        title="Authentication monitoring"
        description="Every request is re-authenticated from scratch: identity, status, signature, credential record, agent binding, revocation, expiry, usage limit, task identity, time window and scope."
        icon={<Activity className="h-5 w-5" />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Requests evaluated" value={stats.total} icon={<Activity className="h-4 w-4" />} tone="blue" />
        <StatCard label="Passed (recent)" value={stats.passed} icon={<CircleCheck className="h-4 w-4" />} tone="green" />
        <StatCard label="Failed (recent)" value={stats.failed} icon={<CircleX className="h-4 w-4" />} tone="red" />
        <StatCard
          label="Failure rate"
          value={stats.sampled ? `${Math.round((stats.failed / stats.sampled) * 100)}%` : "—"}
          icon={<ShieldAlert className="h-4 w-4" />}
          tone="amber"
          hint={`of the latest ${stats.sampled} requests`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Where authentication failed" subtitle="The check that stopped each failed request">
          {stats.reasons.length ? <HorizontalBars data={stats.reasons} color="#dc2626" /> : <EmptyState title="No failures recorded" />}
          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            A failure at <b>Agent binding</b> means a credential was presented by an agent it was not issued to. IDENTRIX treats this as
            suspected theft: the credential is revoked and a critical alert is raised.
          </div>
        </Card>

        <Card
          title="Authentication events"
          className="lg:col-span-2"
          actions={
            <div className="flex gap-1">
              {(["all", "passed", "failed"] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => {
                    setFilter(f);
                    setOffset(0);
                  }}
                  className={cx("rounded-lg px-2.5 py-1 text-xs font-medium capitalize", filter === f ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
                >
                  {f}
                </button>
              ))}
            </div>
          }
        >
          <ErrorBanner message={page.error} onRetry={() => void page.reload()} />
          {page.loading && !page.data ? (
            <Loading />
          ) : !page.data?.items.length ? (
            <EmptyState title="No events" />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th />
                    <Th>Time</Th>
                    <Th>Agent</Th>
                    <Th>Request</Th>
                    <Th>Result</Th>
                    <Th>Decision</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {page.data.items.map((r) => (
                    <Fragment key={r.id}>
                      <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                        <Td>
                          <ChevronRight className={cx("h-4 w-4 text-slate-400 transition", expanded === r.id && "rotate-90")} />
                        </Td>
                        <Td className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</Td>
                        <Td className="font-medium">{r.agent_code ?? r.claimed_agent_id.slice(0, 12)}</Td>
                        <Td className="font-mono text-xs">
                          {r.resource}:{r.action}
                        </Td>
                        <Td>
                          {r.authenticated ? (
                            <Badge tone="green">{r.auth_checks.length}/{r.auth_checks.length} checks</Badge>
                          ) : (
                            <Badge tone="red">Failed: {titleCase(r.auth_checks[r.auth_checks.length - 1]?.check ?? "unknown")}</Badge>
                          )}
                        </Td>
                        <Td>
                          <DecisionBadge decision={r.decision} />
                        </Td>
                      </tr>
                      {expanded === r.id && (
                        <tr>
                          <td colSpan={6} className="bg-slate-50 px-8 py-4">
                            <AuthChecks checks={r.auth_checks} />
                            {r.failure_reason && <p className="mt-3 text-xs text-red-700">Reason: {r.failure_reason}</p>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </Table>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {offset + 1}–{Math.min(offset + PAGE, page.data.total)} of {page.data.total}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                    Previous
                  </Button>
                  <Button size="sm" variant="secondary" disabled={offset + PAGE >= page.data.total} onClick={() => setOffset(offset + PAGE)}>
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
