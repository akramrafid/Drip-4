"use client";

import * as React from "react";
import { RefreshCw, Send } from "lucide-react";
import {
  AdminNotice,
  AdminPageHeader,
  AdminStatusPill,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSurfaceClass,
  adminTableWrapClass,
  adminTextareaClass,
  adminTheadClass,
} from "@/components/admin/admin-ui";

const GSM7_RE =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

function getSmsMetrics(text: string) {
  const isGsm = GSM7_RE.test(text);
  const single = isGsm ? 160 : 70;
  const multi = isGsm ? 153 : 67;
  const len = text.length;
  const segments = len === 0 ? 0 : len <= single ? 1 : Math.ceil(len / multi);
  return { isGsm, single, len, segments };
}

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
    <div className="space-y-7">
      <AdminPageHeader
        title="Notifications & Delivery Logs"
        description="Customize email and SMS templates for order, payment, shipping, refund, low-stock, and password reset events."
        actions={
          providerStatus && (
            <div className="flex flex-wrap gap-2">
              <AdminStatusPill
                label={providerStatus.emailConfigured ? "Email: Resend Live" : "Email: Local Preview"}
                tone={providerStatus.emailConfigured ? "positive" : "warning"}
              />
              <AdminStatusPill
                label={providerStatus.smsConfigured ? "SMS: Webhook Live" : "SMS: Local Preview"}
                tone={providerStatus.smsConfigured ? "positive" : "warning"}
              />
            </div>
          )
        }
      />

      {notice && <AdminNotice>{notice}</AdminNotice>}

      {/* Templates */}
      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.id} className={`${adminSurfaceClass} p-4 text-xs`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">{tpl.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {tpl.channel.toUpperCase()} · {tpl.eventKey}
                </p>
              </div>
              <AdminStatusPill
                label={tpl.isEnabled ? "Enabled" : "Muted"}
                tone={tpl.isEnabled ? "positive" : "neutral"}
              />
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
                  className={`${adminBtnSecondary} h-7 px-3`}
                >
                  Edit template
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendTest(tpl.eventKey)}
                  className={`${adminBtnSecondary} h-7 px-3`}
                >
                  <Send className="size-3" /> Send test
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {selected && (
        <form onSubmit={handleSaveTemplate} className={`${adminSurfaceClass} space-y-3 p-6 text-xs`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit Template: {selected.name}</h2>
            <button type="button" onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground">
              Close
            </button>
          </div>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className={`${adminInputClass} w-full`}
          />
          <textarea
            required
            rows={5}
            value={bodyTemplate}
            onChange={(e) => setBodyTemplate(e.target.value)}
            className={`${adminTextareaClass} font-mono`}
          />
          {selected.channel === "sms" && (() => {
            const m = getSmsMetrics(bodyTemplate);
            return (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  m.segments > 1
                    ? "border-[var(--admin-warning)] bg-muted/50 text-foreground"
                    : "border-border bg-muted/20 text-muted-foreground"
                }`}
              >
                <span className="font-medium text-foreground">
                  {m.len} / {m.single} chars ({m.segments || 1} SMS{" "}
                  {m.isGsm ? "GSM-7 English" : "Unicode/Bangla"})
                </span>
                {m.segments > 1 && (
                  <p className="mt-0.5 text-muted-foreground">
                    Longer than 1 SMS ({m.single} char limit). Shorten text or use &quot;Tk&quot;
                    instead of &quot;৳&quot; to avoid multi-SMS billing.
                  </p>
                )}
              </div>
            );
          })()}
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
            <button type="submit" className={adminBtnPrimary}>
              Save template
            </button>
          </div>
        </form>
      )}

      {/* Delivery Log */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Delivery & Preview Log
          </h2>
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="Test recipient email"
            className={`${adminInputClass} h-8 w-56`}
          />
        </div>
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Subject & Preview</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Retry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No notifications dispatched yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/35">
                    <td className="px-4 py-3 font-mono text-[11px]">{log.eventKey}</td>
                    <td className="px-4 py-3">{log.recipient}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{log.subject}</p>
                      <p className="max-w-md truncate text-muted-foreground">{log.bodyPreview}</p>
                      {log.errorMessage && (
                        <p className="text-[var(--admin-danger)]">{log.errorMessage}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <AdminStatusPill label={`${log.status} (${log.provider})`} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleRetry(log.id)}
                          className={`${adminBtnSecondary} h-7 px-2.5`}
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
