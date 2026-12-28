"use client";

import * as React from "react";
import { Key, RefreshCw, ToggleLeft, Trash2, Webhook } from "lucide-react";

const API_KEY_SCOPES = [
  "products:read",
  "products:write",
  "orders:read",
  "orders:write",
  "inventory:read",
  "inventory:write",
] as const;

const WEBHOOK_EVENT_TYPES = [
  "order.created",
  "order.updated",
  "order.refunded",
  "return.requested",
  "product.updated",
  "inventory.low_stock",
] as const;

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

interface WebhookRow {
  id: string;
  name: string;
  url: string;
  secretPreview: string;
  events: string[];
  isActive: boolean;
}

interface DeliveryRow {
  id: string;
  endpointName: string;
  eventType: string;
  status: string;
  responseStatus: number | null;
  attempts: number;
  createdAt: string;
}

interface FlagRow {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  category: string;
}

interface ReadinessData {
  couriers: Record<string, { name: string; liveConfigured: boolean; requiredEnv: string[] }>;
  payments: {
    sslcommerz: { configured: boolean; sandbox: boolean };
    bkashTokenized: { configured: boolean };
    nagadCheckout: { configured: boolean };
  };
  notifications: {
    emailProvider: string;
    emailConfigured: boolean;
    smsProvider: string;
    smsConfigured: boolean;
  };
}

export function AdminIntegrationsPanel() {
  const [apiKeys, setApiKeys] = React.useState<ApiKeyRow[]>([]);
  const [webhooks, setWebhooks] = React.useState<WebhookRow[]>([]);
  const [deliveries, setDeliveries] = React.useState<DeliveryRow[]>([]);
  const [flags, setFlags] = React.useState<FlagRow[]>([]);
  const [readiness, setReadiness] = React.useState<ReadinessData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = React.useState<string | null>(null);

  // New API Key form
  const [keyName, setKeyName] = React.useState("");
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>([
    "products:read",
    "orders:read",
    "inventory:read",
  ]);

  // New Webhook form
  const [whName, setWhName] = React.useState("");
  const [whUrl, setWhUrl] = React.useState("");
  const [whEvents, setWhEvents] = React.useState<string[]>(["order.created", "order.updated"]);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/admin/integrations", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setApiKeys(data.apiKeys ?? []);
      setWebhooks(data.webhooks ?? []);
      setDeliveries(data.deliveries ?? []);
      setFlags(data.featureFlags ?? []);
      setReadiness(data.readiness ?? null);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setApiKeys(data.apiKeys ?? []);
          setWebhooks(data.webhooks ?? []);
          setDeliveries(data.deliveries ?? []);
          setFlags(data.featureFlags ?? []);
          setReadiness(data.readiness ?? null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleFlag = async (flag: FlagRow) => {
    await fetch("/api/admin/integrations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "feature_flag", key: flag.key, enabled: !flag.enabled }),
    });
    await load();
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevealedSecret(null);
    const res = await fetch("/api/admin/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_api_key",
        name: keyName,
        scopes: selectedScopes,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setKeyName("");
      setRevealedSecret(`API Key (copy now — shown once): ${data.apiKey.rawKey}`);
      await load();
    } else {
      setNotice(data.error || "Could not create API key.");
    }
  };

  const handleRevokeKey = async (id: string) => {
    await fetch("/api/admin/integrations", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "api_key", id }),
    });
    await load();
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevealedSecret(null);
    const res = await fetch("/api/admin/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_webhook",
        name: whName,
        url: whUrl,
        events: whEvents,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setWhName("");
      setWhUrl("");
      setRevealedSecret(`Webhook Signing Secret (HMAC-SHA256): ${data.webhook.secret}`);
      await load();
    } else {
      setNotice(data.error || "Could not register webhook.");
    }
  };

  const handleTestWebhooks = async () => {
    await fetch("/api/admin/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test_webhook", eventType: "order.created" }),
    });
    setNotice("Dispatched signed test event to all active order.created subscribers.");
    await load();
  };

  const handleRetryDelivery = async (deliveryId: string) => {
    await fetch("/api/admin/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry_delivery", deliveryId }),
    });
    await load();
  };

  if (loading) return <p className="py-10 text-sm text-muted-foreground">Loading integrations…</p>;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">
          Integrations, API Keys, Webhooks & Extensions
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Control runtime feature flags, partner REST API v1 keys, HMAC-SHA256 signed outbound
          webhooks, and provider credential readiness.
        </p>
      </div>

      {revealedSecret && (
        <div className="rounded-2xl border border-foreground bg-muted/40 p-4 font-mono text-xs break-all">
          {revealedSecret}
        </div>
      )}
      {notice && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">{notice}</p>
      )}

      {/* Provider Readiness */}
      {readiness && (
        <section className="rounded-2xl border border-border p-6">
          <h2 className="text-base font-medium">External Provider Readiness (Honest Status)</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {Object.entries(readiness.couriers).map(([key, c]) => (
              <div key={key} className="rounded-xl border border-border/80 p-3">
                <p className="font-medium text-foreground">{c.name}</p>
                <p className="mt-1 text-muted-foreground">
                  {c.liveConfigured ? "Live API Ready" : "Sandbox Mode (no env keys)"}
                </p>
              </div>
            ))}
            <div className="rounded-xl border border-border/80 p-3">
              <p className="font-medium text-foreground">SSLCommerz Gateway</p>
              <p className="mt-1 text-muted-foreground">
                {readiness.payments.sslcommerz.configured
                  ? `Configured (${readiness.payments.sslcommerz.sandbox ? "Sandbox" : "Live"})`
                  : "Adapter Ready (unconfigured)"}
              </p>
            </div>
            <div className="rounded-xl border border-border/80 p-3">
              <p className="font-medium text-foreground">bKash / Nagad Direct API</p>
              <p className="mt-1 text-muted-foreground">
                {readiness.payments.bkashTokenized.configured ||
                readiness.payments.nagadCheckout.configured
                  ? "Partially Configured"
                  : "Manual TrxID Live · Direct API unconfigured"}
              </p>
            </div>
            <div className="rounded-xl border border-border/80 p-3">
              <p className="font-medium text-foreground">Email (Resend)</p>
              <p className="mt-1 text-muted-foreground">
                {readiness.notifications.emailConfigured ? "Live Connected" : "Local Preview Log"}
              </p>
            </div>
            <div className="rounded-xl border border-border/80 p-3">
              <p className="font-medium text-foreground">SMS Webhook</p>
              <p className="mt-1 text-muted-foreground">
                {readiness.notifications.smsConfigured ? "Live Connected" : "Local Preview Log"}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Feature Flags */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <h2 className="inline-flex items-center gap-2 text-base font-medium">
          <ToggleLeft className="size-4" /> Runtime Feature Flags & Extensions
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {flags.map((flag) => (
            <div
              key={flag.key}
              className="flex items-start justify-between gap-4 rounded-xl border border-border/80 p-4 text-xs"
            >
              <div>
                <p className="font-medium text-foreground">{flag.name}</p>
                <p className="mt-0.5 text-muted-foreground">{flag.description}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{flag.key}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleFlag(flag)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium ${
                  flag.enabled
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground"
                }`}
              >
                {flag.enabled ? "Enabled" : "Off"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Partner REST API v1 Keys */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <h2 className="inline-flex items-center gap-2 text-base font-medium">
          <Key className="size-4" /> Partner REST API v1 Keys (`/api/v1/products`, `/orders`, `/inventory`)
        </h2>
        <form onSubmit={handleCreateKey} className="space-y-3 rounded-xl bg-muted/20 p-4 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              required
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Key name (e.g. ERP Sync, POS Terminal)"
              className="h-9 flex-1 rounded-lg border border-border bg-background px-3"
            />
            <button
              type="submit"
              className="h-9 rounded-full bg-foreground px-4 font-medium text-background"
            >
              Generate key
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            {API_KEY_SCOPES.map((scope) => {
              const checked = selectedScopes.includes(scope);
              return (
                <label key={scope} className="inline-flex items-center gap-1.5 font-mono">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedScopes((prev) =>
                        checked ? prev.filter((s) => s !== scope) : [...prev, scope],
                      )
                    }
                    className="accent-foreground"
                  />
                  {scope}
                </label>
              );
            })}
          </div>
        </form>

        <div className="space-y-2 text-xs">
          {apiKeys.map((k) => (
            <div
              key={k.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 px-4 py-3"
            >
              <div>
                <p className="font-medium text-foreground">
                  {k.name} <span className="font-mono text-muted-foreground">({k.keyPrefix}…)</span>
                </p>
                <p className="text-muted-foreground">
                  Scopes: {k.scopes.join(", ")} ·{" "}
                  {k.lastUsedAt ? `Last used ${new Date(k.lastUsedAt).toLocaleString()}` : "Unused"}
                </p>
              </div>
              {k.isActive ? (
                <button
                  type="button"
                  onClick={() => void handleRevokeKey(k.id)}
                  className="rounded-full border border-destructive/40 px-3 py-1 text-destructive hover:bg-destructive/10"
                >
                  Revoke
                </button>
              ) : (
                <span className="text-muted-foreground">Revoked</span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Signed Outbound Webhooks */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-base font-medium">
            <Webhook className="size-4" /> Signed Outbound Webhooks (HMAC-SHA256)
          </h2>
          <button
            type="button"
            onClick={handleTestWebhooks}
            className="rounded-full border border-border px-3.5 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Send test event
          </button>
        </div>

        <form onSubmit={handleCreateWebhook} className="space-y-3 rounded-xl bg-muted/20 p-4 text-xs">
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              required
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="Endpoint label"
              className="h-9 rounded-lg border border-border bg-background px-3"
            />
            <input
              required
              type="url"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://example.com/webhooks/drip4"
              className="h-9 rounded-lg border border-border bg-background px-3 sm:col-span-2"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              {WEBHOOK_EVENT_TYPES.map((ev) => {
                const checked = whEvents.includes(ev);
                return (
                  <label key={ev} className="inline-flex items-center gap-1.5 font-mono">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setWhEvents((prev) =>
                          checked ? prev.filter((x) => x !== ev) : [...prev, ev],
                        )
                      }
                      className="accent-foreground"
                    />
                    {ev}
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="h-9 rounded-full bg-foreground px-4 font-medium text-background"
            >
              Add webhook
            </button>
          </div>
        </form>

        {webhooks.length > 0 && (
          <div className="space-y-2 text-xs">
            {webhooks.map((w) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 px-4 py-3"
              >
                <div>
                  <p className="font-medium text-foreground">{w.name}</p>
                  <p className="font-mono text-muted-foreground">
                    {w.url} · Secret {w.secretPreview}
                  </p>
                  <p className="text-muted-foreground">Events: {w.events.join(", ")}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/admin/integrations", {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ kind: "webhook", id: w.id }),
                    });
                    await load();
                  }}
                  className="inline-flex size-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {deliveries.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/35 text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Endpoint</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Attempts</th>
                  <th className="px-3 py-2 text-right">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-mono">{d.eventType}</td>
                    <td className="px-3 py-2">{d.endpointName}</td>
                    <td className="px-3 py-2">
                      {d.status} {d.responseStatus ? `(HTTP ${d.responseStatus})` : ""}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{d.attempts}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRetryDelivery(d.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 hover:bg-muted"
                      >
                        <RefreshCw className="size-3" /> Retry
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
