"use client";

// One-click demonstration scenarios that run through the real access pipeline.

import { FlaskConical, Play } from "lucide-react";
import { useState } from "react";

import { AccessRequestDetail } from "@/components/AccessDetails";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, DECISION_TONE, ErrorBanner, Loading, Modal } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { ScenarioResult } from "@/types";

const DEPT_TONE = { FINANCE: "blue", HR: "violet", IT: "slate", OPERATIONS: "slate" } as const;

export function ScenarioPanel({ onRan }: { onRan?: () => void }) {
  const scenarios = useApi(() => api.scenarios(), []);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const run = async (key: string) => {
    setRunning(key);
    setError(null);
    try {
      const res = await api.runScenario(key);
      setResult(res);
      toast(`${res.title}: ${res.request.decision}${res.credential_revoked ? " · credential revoked" : ""}`, res.request.decision === "ALLOW" ? "success" : "info");
      onRan?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scenario failed");
    } finally {
      setRunning(null);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-violet-600" /> Demonstration scenarios
        </span>
      }
      subtitle="Simulated Finance, HR and IT agents. Each run issues a real short-lived credential and goes through authentication, risk scoring and audit logging."
    >
      <ErrorBanner message={error ?? scenarios.error} />
      {scenarios.loading && !scenarios.data ? (
        <Loading />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {scenarios.data?.map((s) => (
            <div key={s.key} className="flex flex-col rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <Badge tone={DEPT_TONE[s.department]}>{s.department}</Badge>
                <Badge tone={DECISION_TONE[s.expected]}>expects {s.expected}</Badge>
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">{s.title}</p>
              <p className="mt-1 flex-1 text-xs text-slate-500">{s.description}</p>
              <p className="mt-2 font-mono text-[11px] text-slate-400">
                {s.resource}:{s.action}
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-3"
                icon={<Play className="h-3.5 w-3.5" />}
                loading={running === s.key}
                disabled={running !== null}
                onClick={() => void run(s.key)}
              >
                Run scenario
              </Button>
            </div>
          ))}
        </div>
      )}

      <Modal open={result !== null} onClose={() => setResult(null)} title={result ? `Result – ${result.title}` : ""} wide>
        {result && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge tone={result.matched_expectation ? "green" : "amber"}>
                {result.matched_expectation ? "Matched expected decision" : `Expected ${result.expected}`}
              </Badge>
              {result.credential_revoked && <Badge tone="red">Credential revoked</Badge>}
              {result.alerts_raised > 0 && <Badge tone="amber">{result.alerts_raised} alert(s) raised</Badge>}
            </div>
            <AccessRequestDetail request={result.request} />
          </div>
        )}
      </Modal>
    </Card>
  );
}
