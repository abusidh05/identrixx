"use client";

// Public landing page with the administrator sign-in form.

import { FingerprintPattern, Gauge, KeyRound, LogIn, RefreshCw, ScrollText, ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";

import { Button, ErrorBanner, Field, inputClass } from "@/components/ui";
import { API_BASE_URL, api } from "@/lib/api";
import { loadSession, saveSession } from "@/lib/session";

const MODULES = [
  {
    icon: FingerprintPattern,
    title: "Unique agent identities",
    text: "Every agent gets a unique ID and SHA-256 identity fingerprint bound to a verified owner and a declared purpose.",
  },
  {
    icon: KeyRound,
    title: "Short-lived credentials",
    text: "HMAC-signed, task-bound tokens with expiry, use limits and instant revocation. Only token hashes are stored.",
  },
  {
    icon: RefreshCw,
    title: "Continuous authentication",
    text: "Identity, signature, binding, expiry, task window and scope are re-verified on every single request.",
  },
  {
    icon: Gauge,
    title: "Risk-based decisions",
    text: "Sensitivity, behaviour and prompt-injection signals drive ALLOW → RESTRICT → ESCALATE → BLOCK outcomes.",
  },
  {
    icon: ScrollText,
    title: "Tamper-evident audit",
    text: "SHA-256 hash-chained records with independent verification that pinpoints altered or deleted entries.",
  },
];

function SignIn() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(params.get("expired") ? "Your session expired. Please sign in again." : null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (loadSession()) router.replace("/dashboard");
  }, [router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api.login(username, password);
      saveSession({ token: res.access_token, username: res.username, expiresAt: res.expires_at });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
      <h2 className="text-lg font-semibold text-slate-900">Administrator sign in</h2>
      <p className="mt-1 text-sm text-slate-500">Access the IDENTRIX control plane.</p>
      <div className="mt-5 space-y-4">
        <ErrorBanner message={error} />
        <Field label="Username">
          <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Password" hint="Set with ADMIN_PASSWORD in the backend .env file.">
          <input
            className={inputClass}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>
        <Button type="submit" className="w-full" loading={pending} icon={<LogIn className="h-4 w-4" />}>
          Sign in
        </Button>
      </div>
      <p className="mt-4 text-xs text-slate-400">API: {API_BASE_URL}</p>
    </form>
  );
}

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-emerald-50/40">
      <header className="mx-auto flex max-w-6xl items-center gap-2.5 px-6 py-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-blue-600 text-white">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-sm font-bold tracking-[0.18em] text-slate-900">IDENTRIX</span>
          <span className="block text-xs text-slate-500">Zero Trust IAM for AI Agents</span>
        </span>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-6 pb-16 pt-6 lg:grid-cols-[1.4fr_1fr] lg:pt-12">
        <div>
          <p className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            Following NIST SP 800-207 Zero Trust principles
          </p>
          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl">
            <span className="block">Every Agent.</span>
            <span className="block">Every Request.</span>
            Every Action. <span className="bg-gradient-to-r from-brand-600 to-blue-600 bg-clip-text text-transparent">Verified.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base text-slate-600">
            IDENTRIX authenticates, authorises, risk-scores and records every action an autonomous AI agent takes, so
            agents never hold unrestricted or permanent privileges.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {MODULES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-xl border border-slate-200 bg-white/80 p-4">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-brand-600" />
                  <p className="text-sm font-semibold text-slate-900">{title}</p>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{text}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:pt-10">
          <Suspense>
            <SignIn />
          </Suspense>
          <p className="mt-4 text-center text-xs text-slate-500">
            University research prototype · fictional demonstration data only.
          </p>
        </div>
      </section>
    </main>
  );
}
