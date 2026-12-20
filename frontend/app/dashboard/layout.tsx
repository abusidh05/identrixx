"use client";

// Guards every dashboard page: requires a valid admin session.

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Shell } from "@/components/Shell";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { loadSession, type Session } from "@/lib/session";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    const current = loadSession();
    if (!current) {
      router.replace("/");
      return;
    }
    setSession(current);
    api
      .me()
      .then((me) => setDemoMode(me.demo_mode))
      .catch(() => undefined);
  }, [router]);

  if (!session) return <Loading label="Checking session…" />;
  return (
    <Shell session={session} demoMode={demoMode}>
      {children}
    </Shell>
  );
}
