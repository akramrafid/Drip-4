"use client";

import * as React from "react";
import { CompactBreakdown, type BreakdownItem } from "@/components/ui/compact-breakdown";

export type InventoryMetricId = "units" | "value" | "variants";

export interface InventoryBreakdownData {
  byMetric: Record<
    InventoryMetricId,
    {
      items: BreakdownItem[];
      totalLabel: string;
    }
  >;
  categoryCount: number;
  productCount: number;
}

const METRIC_PERIODS: { id: InventoryMetricId; label: string }[] = [
  { id: "units", label: "Units" },
  { id: "value", label: "Value" },
  { id: "variants", label: "Sizes" },
];

const AGENT_COLOR_TOKENS = [
  "var(--ds-agent-1)",
  "var(--ds-agent-2)",
  "var(--ds-agent-3)",
  "var(--ds-agent-4)",
  "var(--ds-agent-5)",
  "var(--ds-agent-6)",
  "var(--ds-agent-7)",
  "var(--ds-agent-8)",
];

function formatValueForMetric(metric: InventoryMetricId, value: number): string {
  const rounded = Math.round(value);
  if (metric === "value") {
    return `৳${rounded.toLocaleString("en-US")}`;
  }
  return rounded.toLocaleString("en-US");
}

export function EnigmaInventoryPreview({ data }: { data: InventoryBreakdownData }) {
  const [metric, setMetric] = React.useState<InventoryMetricId>("units");

  const active = data.byMetric[metric];

  const itemsWithTokens: BreakdownItem[] = React.useMemo(
    () =>
      active.items.map((item, idx) => ({
        ...item,
        color: AGENT_COLOR_TOKENS[idx % AGENT_COLOR_TOKENS.length],
      })),
    [active.items],
  );

  const handleMetricChange = React.useCallback((nextId: string) => {
    if (nextId === "units" || nextId === "value" || nextId === "variants") {
      setMetric(nextId);
    }
  }, []);

  const footerText = `${data.categoryCount} categories · ${data.productCount} published pieces · live SQLite catalog`;

  return (
    <div
      style={{
        minHeight: "100svh",
        background: "var(--ds-page)",
        color: "var(--ds-ink)",
        fontFamily: "var(--ds-font)",
        fontSize: "var(--ds-text-md)",
        lineHeight: "20px",
        padding: "var(--ds-space-7)",
      }}
    >
      <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: "var(--ds-space-7)" }}>
        <header style={{ display: "grid", gap: "var(--ds-space-2)" }}>
          <p
            style={{
              margin: 0,
              fontSize: "var(--ds-text-xs)",
              fontFamily: "var(--ds-font-mono)",
              color: "var(--ds-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            Enigma Kit · @enigma-kit/compact-breakdown
          </p>
          <h1
            style={{
              margin: 0,
              fontSize: "var(--ds-text-xl)",
              lineHeight: "28px",
              fontWeight: 500,
              color: "var(--ds-ink)",
            }}
          >
            DRIP 4 Live Inventory Breakdown
          </h1>
          <p style={{ margin: 0, color: "var(--ds-muted)" }}>
            Connected directly to published products and variant stock in SQLite. Switch between
            Units, Value (BDT), and Sizes in either card to test controlled props and callbacks in
            light and dark themes.
          </p>
        </header>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "var(--ds-space-6)",
          }}
        >
          {(["light", "dark"] as const).map((theme) => (
            <section
              key={theme}
              data-theme={theme}
              aria-label={`CompactBreakdown in ${theme} mode`}
              style={{
                background: "var(--ds-page)",
                color: "var(--ds-ink)",
                border: "1px solid var(--ds-border)",
                borderRadius: "var(--ds-radius-lg)",
                padding: "var(--ds-space-6)",
                display: "grid",
                gap: "var(--ds-space-4)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "var(--ds-text-xs)",
                  fontFamily: "var(--ds-font-mono)",
                  color: "var(--ds-muted)",
                }}
              >
                <span>data-theme=&quot;{theme}&quot;</span>
                <span>{theme === "light" ? "Light surface" : "Dark surface"}</span>
              </div>

              <CompactBreakdown
                title="Catalog inventory by piece"
                items={itemsWithTokens}
                periods={METRIC_PERIODS}
                period={metric}
                onPeriodChange={handleMetricChange}
                format={(n) => formatValueForMetric(metric, n)}
                totalLabel={active.totalLabel}
                emptyText="No published pieces found in inventory"
                footer={<span>{footerText}</span>}
              />
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
