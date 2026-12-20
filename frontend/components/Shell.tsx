"use client";

// Dashboard chrome: responsive sidebar, top bar with alerts and sign-out.

import {
  Activity,
  Bell,
  Bot,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Badge, cx } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import { clearSession, type Session } from "@/lib/session";

export const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/agents", label: "Agent Management", icon: Bot },
  { href: "/dashboard/credentials", label: "Credential Management", icon: KeyRound },
  { href: "/dashboard/authentication", label: "Authentication Monitoring", icon: Activity },
  { href: "/dashboard/risk", label: "Risk Assessment", icon: Gauge },
  { href: "/dashboard/decisions", label: "Access Control Decisions", icon: Scale },
  { href: "/dashboard/audit", label: "Audit Logs", icon: ScrollText },
  { href: "/dashboard/settings", label: "System Settings", icon: Settings },
];

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-blue-600 text-white shadow-sm">
        <ShieldCheck className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-sm font-bold tracking-[0.18em] text-slate-900">IDENTRIX</span>
        <span className="block text-[11px] text-slate-500">Zero Trust IAM for AI Agents</span>
      </span>
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="mt-6 space-y-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={cx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className={cx("h-4 w-4", active ? "text-brand-600" : "text-slate-400")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function AlertsMenu() {
  const [open, setOpen] = useState(false);
  const alerts = useApi(() => api.alerts(true), []);
  const { reload } = alerts;

  // Poll for new alerts every 20 seconds.
  useEffect(() => {
    const timer = setInterval(() => void reload(), 20000);
    return () => clearInterval(timer);
  }, [reload]);

  const items = alerts.data ?? [];
  const acknowledge = async (id: string) => {
    await api.acknowledgeAlert(id);
    void reload();
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        aria-label={`${items.length} open alerts`}
      >
        <Bell className="h-5 w-5" />
        {items.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {items.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-slate-900">Open security alerts</p>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600" aria-label="Close alerts">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">No open alerts.</p>}
            {items.map((a) => (
              <div key={a.id} className="border-b border-slate-100 px-4 py-3 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={a.severity === "CRITICAL" ? "red" : a.severity === "HIGH" ? "amber" : "blue"}>{a.severity}</Badge>
                  <span className="text-xs text-slate-400">{relativeTime(a.created_at)}</span>
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-800">{a.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">{a.message}</p>
                <button onClick={() => void acknowledge(a.id)} className="mt-2 text-xs font-medium text-brand-700 hover:underline">
                  Acknowledge
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Shell({ session, demoMode, children }: { session: Session; demoMode: boolean; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();

  const signOut = () => {
    clearSession();
    router.replace("/");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white px-4 py-5 lg:flex">
        <Brand />
        <NavLinks />
        <div className="mt-auto rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
          University research prototype · fictional demonstration data only.
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white px-4 py-5 shadow-xl">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setMobileOpen(false)} className="rounded-lg p-1 text-slate-500" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            {demoMode && <Badge tone="violet">Demo mode · simulated agents</Badge>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <AlertsMenu />
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-800">{session.username}</p>
              <p className="text-xs text-slate-500">Administrator</p>
            </div>
            <button onClick={signOut} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700" aria-label="Sign out" title="Sign out">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
