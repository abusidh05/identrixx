"use client";

// Recharts visualisations used on the Overview and Risk pages.

import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { DECISION_COLOR } from "@/components/ui";
import { formatTime } from "@/lib/format";
import type { Overview } from "@/types";

const BAND_COLORS = ["#059669", "#2563eb", "#d97706", "#dc2626"];

export function ActivityChart({ data }: { data: Overview["activity_24h"] }) {
  const rows = data.map((d) => ({ ...d, label: formatTime(d.hour) }));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} interval={3} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "#f8fafc" }} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {(["ALLOW", "RESTRICT", "ESCALATE", "BLOCK"] as const).map((d) => (
            <Bar key={d} dataKey={d} stackId="a" fill={DECISION_COLOR[d]} radius={d === "BLOCK" ? [3, 3, 0, 0] : 0} maxBarSize={18} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiskDistributionChart({ data }: { data: Overview["risk_distribution"] }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="count" nameKey="band" innerRadius={52} outerRadius={78} paddingAngle={2} strokeWidth={0}>
              {data.map((_, i) => (
                <Cell key={i} fill={BAND_COLORS[i % BAND_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-slate-900">{total}</span>
          <span className="text-xs text-slate-500">scored</span>
        </div>
      </div>
      <ul className="w-full space-y-2">
        {data.map((d, i) => (
          <li key={d.band} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 whitespace-nowrap text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: BAND_COLORS[i] }} />
              {d.band} <span className="text-xs text-slate-400">({d.range})</span>
            </span>
            <span className="font-medium tabular-nums text-slate-900">{d.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HorizontalBars({ data, color = "#059669" }: { data: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.label}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-600">{d.label}</span>
            <span className="tabular-nums text-slate-500">{d.value}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
