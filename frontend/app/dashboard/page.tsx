"use client";

// Overview: KPIs, 24-hour activity, risk distribution, recent events, chain status, demo scenarios.

import {
  Activity,
  Ban,
  Bot,
  CircleCheck,
  KeyRound,
  LayoutDashboard,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";

import { ActivityChart, RiskDistributionChart } from "@/components/Charts";
import { ScenarioPanel } from "@/components/ScenarioPanel";
import { Badge, Button, Card, DecisionBadge, ErrorBanner, Loading, PageHeader, RiskScore, StatCard } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { relativeTime, shortHash, titleCase } from "@/lib/format";

export default function OverviewPage() {
  const overview = useApi(() => api.overview(), []);
  const data = overview.data;

  return (
    <>
      <PageHeader
        title="Security overview"
        description="Live state of agent identities, credentials, access decisions and audit integrity."
        icon={<LayoutDashboard className="h-5 w-5" />}
        actions={
          <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void overview.reload()} loading={overview.loading && !!data}>
            Refresh
          </Button>
        }
      />
      <ErrorBanner message={overview.error} onRetry={() => void overview.reload()} />

      {!data ? (
        overview.loading && <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Registered agents" value={data.agents_total} icon={<Bot className="h-4 w-4" />} tone="teal" />
            <StatCard label="Active agents" value={data.agents_active} icon={<Users className="h-4 w-4" />} tone="green" />
            <StatCard label="Active credentials" value={data.active_credentials} icon={<KeyRound className="h-4 w-4" />} tone="blue" />
            <StatCard
              label="Auth requests"
              value={data.authentication_requests}
              icon={<Activity className="h-4 w-4" />}
              hint={`${data.authentication_failures} failed authentication`}
            />
            <StatCard label="Allowed" value={data.decisions.ALLOW} icon={<CircleCheck className="h-4 w-4" />} tone="green" />
            <StatCard label="Restricted" value={data.decisions.RESTRICT} icon={<ShieldCheck className="h-4 w-4" />} tone="blue" />
            <StatCard
              label="Escalated"
              value={data.decisions.ESCALATE}
              icon={<UserCheck className="h-4 w-4" />}
              tone="amber"
              hint={`${data.pending_reviews} awaiting review`}
            />
            <StatCard
              label="Blocked"
              value={data.decisions.BLOCK}
              icon={<Ban className="h-4 w-4" />}
              tone="red"
              hint={`${data.open_alerts} open alerts`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Access decisions – last 24 hours" subtitle="Hourly requests by decision" className="lg:col-span-2">
              <ActivityChart data={data.activity_24h} />
            </Card>
            <Card
              title="Risk distribution"
              subtitle={`Bands follow current thresholds (${data.thresholds.restrict} / ${data.thresholds.escalate} / ${data.thresholds.block})`}
            >
              <RiskDistributionChart data={data.risk_distribution} />
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card
              title="Recent security events"
              subtitle="Latest entries in the hash-chained audit log"
              className="lg:col-span-2"
              actions={
                <Link href="/dashboard/audit" className="text-xs font-medium text-brand-700 hover:underline">
                  View all
                </Link>
              }
              bodyClassName="p-0"
            >
              <ul className="divide-y divide-slate-100">
                {data.recent_events.map((e) => (
                  <li key={e.sequence} className="flex items-start gap-3 px-5 py-3">
                    <span className="mt-1 font-mono text-xs text-slate-400">#{e.sequence}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-slate-800">{e.action}</p>
                      <p className="text-xs text-slate-500">
                        {titleCase(e.event_type)} · {e.actor} · {relativeTime(e.timestamp)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {e.risk_score !== null && <RiskScore score={e.risk_score} />}
                      {e.decision && <DecisionBadge decision={e.decision} />}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <div className="space-y-6">
              <Card title="Audit chain integrity">
                <div className="flex items-start gap-3">
                  <span
                    className={
                      data.audit_chain.valid
                        ? "flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"
                        : "flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600"
                    }
                  >
                    {data.audit_chain.valid ? <Link2 className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {data.audit_chain.valid ? "Chain verified" : "Tampering detected"}
                    </p>
                    <p className="text-xs text-slate-500">{data.audit_chain.records} SHA-256 linked records</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-400">head {shortHash(data.audit_chain.head_hash, 16)}</p>
                  </div>
                </div>
                <Link href="/dashboard/audit" className="mt-4 inline-block text-xs font-medium text-brand-700 hover:underline">
                  Open audit log →
                </Link>
              </Card>

              <Card title="Attention needed">
                <ul className="space-y-3 text-sm">
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-600">
                      <UserCheck className="h-4 w-4 text-amber-600" /> Escalations awaiting review
                    </span>
                    <Badge tone={data.pending_reviews ? "amber" : "slate"}>{data.pending_reviews}</Badge>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-600">
                      <TriangleAlert className="h-4 w-4 text-red-600" /> Open security alerts
                    </span>
                    <Badge tone={data.open_alerts ? "red" : "slate"}>{data.open_alerts}</Badge>
                  </li>
                </ul>
                <Link href="/dashboard/decisions" className="mt-4 inline-block text-xs font-medium text-brand-700 hover:underline">
                  Review decisions →
                </Link>
              </Card>
            </div>
          </div>

          <ScenarioPanel onRan={() => void overview.reload()} />
        </div>
      )}
    </>
  );
}
