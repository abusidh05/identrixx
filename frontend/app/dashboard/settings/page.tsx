"use client";

// System settings: risk thresholds, injection floor, credential policy, demo data reset.

import { RotateCcw, Save, Server, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { useToast } from "@/components/Toast";
import { Badge, Button, Card, ErrorBanner, Field, Loading, Modal, PageHeader, inputClass } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { API_BASE_URL, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Settings } from "@/types";

type Form = Omit<Settings, "updated_at" | "updated_by">;

export default function SettingsPage() {
  const settings = useApi(() => api.settings(), []);
  const me = useApi(() => api.me(), []);
  const health = useApi(() => api.health(), []);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (settings.data) {
      const { updated_at: _a, updated_by: _b, ...rest } = settings.data;
      setForm(rest);
    }
  }, [settings.data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      settings.setData(await api.updateSettings(form));
      toast("Policy saved and recorded in the audit log");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      toast("Demo data reset – a fresh, valid audit chain was created");
      setResetOpen(false);
      void settings.reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Reset failed", "error");
    } finally {
      setResetting(false);
    }
  };

  const num = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => (f ? { ...f, [key]: Number(e.target.value) } : f));

  return (
    <>
      <PageHeader
        title="System settings"
        description="Policy values take effect on the next request. Every change is written to the audit log."
        icon={<SettingsIcon className="h-5 w-5" />}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Risk decision thresholds" className="lg:col-span-2" subtitle={settings.data ? `Last changed ${formatDateTime(settings.data.updated_at)} by ${settings.data.updated_by}` : undefined}>
          {!form ? (
            <Loading />
          ) : (
            <form onSubmit={save} className="space-y-5">
              <ErrorBanner message={error} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="RESTRICT at score ≥" hint="Below this: ALLOW">
                  <input className={inputClass} type="number" min={1} max={99} value={form.restrict_threshold} onChange={num("restrict_threshold")} />
                </Field>
                <Field label="ESCALATE at score ≥">
                  <input className={inputClass} type="number" min={2} max={99} value={form.escalate_threshold} onChange={num("escalate_threshold")} />
                </Field>
                <Field label="BLOCK at score ≥">
                  <input className={inputClass} type="number" min={3} max={100} value={form.block_threshold} onChange={num("block_threshold")} />
                </Field>
              </div>
              <div className="flex h-7 overflow-hidden rounded-lg text-[11px] font-semibold text-white">
                <div className="flex items-center justify-center bg-emerald-600" style={{ width: `${form.restrict_threshold}%` }}>
                  ALLOW
                </div>
                <div className="flex items-center justify-center bg-blue-600" style={{ width: `${Math.max(0, form.escalate_threshold - form.restrict_threshold)}%` }}>
                  RESTRICT
                </div>
                <div className="flex items-center justify-center bg-amber-600" style={{ width: `${Math.max(0, form.block_threshold - form.escalate_threshold)}%` }}>
                  ESCALATE
                </div>
                <div className="flex items-center justify-center bg-red-600" style={{ width: `${Math.max(0, 100 - form.block_threshold)}%` }}>
                  BLOCK
                </div>
              </div>

              <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 accent-emerald-600"
                    checked={form.injection_floor_enabled}
                    onChange={(e) => setForm({ ...form, injection_floor_enabled: e.target.checked })}
                  />
                  <span>
                    <span className="font-medium text-slate-800">Prompt-injection safety floor</span>
                    <span className="block text-xs text-slate-500">Escalate any request whose injection score alone reaches the floor, even if the total is low.</span>
                  </span>
                </label>
                <Field label="Injection floor (1–35)">
                  <input className={inputClass} type="number" min={1} max={35} value={form.injection_floor_score} onChange={num("injection_floor_score")} disabled={!form.injection_floor_enabled} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default credential lifetime (minutes)" hint="1–120">
                  <input className={inputClass} type="number" min={1} max={120} value={form.credential_ttl_minutes} onChange={num("credential_ttl_minutes")} />
                </Field>
                <Field label="Default maximum uses per credential">
                  <input className={inputClass} type="number" min={1} max={10000} value={form.credential_max_uses} onChange={num("credential_max_uses")} />
                </Field>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={saving} icon={<Save className="h-4 w-4" />}>
                  Save policy
                </Button>
              </div>
            </form>
          )}
        </Card>

        <div className="space-y-6">
          <Card
            title={
              <span className="flex items-center gap-2">
                <Server className="h-4 w-4 text-slate-500" /> System information
              </span>
            }
          >
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">API endpoint</dt>
                <dd className="break-all font-mono text-xs">{API_BASE_URL}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-slate-500">API status</dt>
                <dd>{health.data ? <Badge tone="green">{health.data.status}</Badge> : <Badge tone="red">unreachable</Badge>}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-slate-500">Demo mode</dt>
                <dd>{me.data?.demo_mode ? <Badge tone="violet">enabled</Badge> : <Badge>disabled</Badge>}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-slate-500">Environment</dt>
                <dd className="text-xs">{me.data?.environment ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-slate-500">Signed in as</dt>
                <dd className="text-xs">{me.data?.username ?? "—"}</dd>
              </div>
            </dl>
            <a href={`${API_BASE_URL}/docs`} target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs font-medium text-brand-700 hover:underline">
              Open interactive API docs (Swagger) →
            </a>
          </Card>

          <Card title="Demonstration data">
            <p className="text-sm text-slate-600">
              Drop every table and reload the simulated Finance, HR and IT agents with 24 hours of history and a fresh, valid audit chain.
            </p>
            <Button className="mt-4" variant="danger" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setResetOpen(true)} disabled={!me.data?.demo_mode}>
              Reset demo data
            </Button>
          </Card>
        </div>
      </div>

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset demo data?">
        <div className="space-y-4 text-sm text-slate-600">
          <p>All agents, credentials, requests, alerts and audit records will be permanently deleted and replaced with the demonstration dataset.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={resetting} onClick={() => void reset()}>
              Delete and reload
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
