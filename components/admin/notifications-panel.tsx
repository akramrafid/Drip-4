"use client";

import * as React from "react";
import { RefreshCw, Send } from "lucide-react";

interface TemplateRow {
  id: string;
  eventKey: string;
  channel: "email" | "sms";
  name: string;
  subject: string;
  bodyTemplate: string;
  isEnabled: boolean;
}

interface LogRow {
  id: string;
  eventKey: string;
  channel: string;
  recipient: string;
  subject: string;
  bodyPreview: string;
  provider: string;
  status: string;
  errorMessage: string | null;
  attempts: number;
  createdAt: string;
}

export function AdminNotificationsPanel({ canWrite }: { canWrite: boolean }) {
  const [templates, setTemplates] = React.useState<TemplateRow[]>([]);
  const [logs, setLogs] = React.useState<LogRow[]>([]);
  const [providerStatus, setProviderStatus] = React.useState<{
    emailProvider: string;
    emailConfigured: boolean;
    smsProvider: string;
    smsConfigured: boolean;
  } | null>(null);
  const [selected, setSelected] = React.useState<TemplateRow | null>(null);
  const [subject, setSubject] = React.useState("");
  const [bodyTemplate, setBodyTemplate] = React.useState("");
  const [isEnabled, setIsEnabled] = React.useState(true);
  const [testEmail, setTestEmail] = React.useState("admin@drip4.store");
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/admin/notifications", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setTemplates(data.templates ?? []);
      setLogs(data.logs ?? []);
      setProviderStatus(data.providerStatus ?? null);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setTemplates(data.templates ?? []);
        setLogs(data.logs ?? []);
        setProviderStatus(data.providerStatus ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const res = await fetch("/api/admin/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        subject,
        bodyTemplate,
        isEnabled,
      }),
    });
    if (res.ok) {
      setNotice(`Saved template "${selected.name}".`);
      setSelected(null);
      await load();
    }
  };

  const handleSendTest = async (eventKey: string) => {
    const res = await fetch("/api/admin/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test", eventKey, recipient: testEmail }),
    });
    if (res.ok) {
      setNotice(`Test notification (${eventKey}) recorded for ${testEmail}.`);
      await load();
    }
  };

  const handleRetry = async (logId: string) => {
    await fetch("/api/admin/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry", logId }),
    });
    await load();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Notifications & Delivery Logs</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Customize email/SMS templates for order, payment, shipping, refund, low-stock, and
            password reset events.
          </p>
        </div>
        {providerStatus && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-full border border-border px-3 py-1">
              Email: {providerStatus.emailConfigured ? "Resend Live" : "Local Preview Log"}
            </span>
            <span className="rounded-full border border-border px-3 py-1">
              SMS: {providerStatus.smsConfigured ? "Webhook Live" : "Local Preview Log"}
            </span>
          </div>
        )}
      </div>

      {notice && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">{notice}</p>
      )}

      {/* Templates */}
      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.id} className="rounded-2xl border border-border p-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">{tpl.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{tpl.eventKey}</p>
              </div>
              <span className="rounded-full border border-border px-2.5 py-0.5">
                {tpl.isEnabled ? "Enabled" : "Muted"}
              </span>
            </div>
            <p className="mt-2 truncate text-muted-foreground">Subject: {tpl.subject}</p>
            {canWrite && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelected(tpl);
                    setSubject(tpl.subject);
                    setBodyTemplate(tpl.bodyTemplate);
                    setIsEnabled(tpl.isEnabled);
                  }}
                  className="rounded-full border border-border px-3 py-1 font-medium hover:bg-muted"
                >
                  Edit template
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendTest(tpl.eventKey)}
                  className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 hover:bg-muted"
                >
                  <Send className="size-3" /> Send test
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {selected && (
        <form onSubmit={handleSaveTemplate} className="space-y-3 rounded-2xl border border-border bg-muted/20 p-6 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Edit Template: {selected.name}</h2>
            <button type="button" onClick={() => setSelected(null)} className="text-muted-foreground">
              Close
            </button>
          </div>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="h-9 w-full rounded-lg border border-border bg-background px-3"
          />
          <textarea
            required
            rows={5}
            value={bodyTemplate}
            onChange={(e) => setBodyTemplate(e.target.value)}
            className="w-full rounded-xl border border-border bg-background p-3 font-mono"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="accent-foreground"
              />
              Enabled
            </label>
            <button type="submit" className="rounded-full bg-foreground px-4 py-1.5 font-medium text-background">
              Save template
            </button>
          </div>
        </form>
      )}

      {/* Delivery Log */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium">Delivery & Preview Log</h2>
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="Test recipient email"
            className="h-8 rounded-full border border-border bg-background px-3 text-xs"
          />
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/35 uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Subject & Preview</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Retry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No notifications dispatched yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono">{log.eventKey}</td>
                    <td className="px-4 py-3">{log.recipient}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{log.subject}</p>
                      <p className="max-w-md truncate text-muted-foreground">{log.bodyPreview}</p>
                      {log.errorMessage && (
                        <p className="text-destructive">{log.errorMessage}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full border border-border px-2.5 py-0.5">
                        {log.status} ({log.provider})
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleRetry(log.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 hover:bg-muted"
                        >
                          <RefreshCw className="size-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
