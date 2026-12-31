"use client";

import { AdminNotice, adminInputClass, adminSurfaceClass } from "@/components/admin/admin-ui";
import { LIMIT_KEYS, LIMIT_SETTINGS, type LimitKey } from "@/lib/domain/limit-settings";

type Props = {
  store: Record<string, string>;
  onChange: (key: LimitKey, value: string) => void;
  canWrite: boolean;
  shopperAddressKnown: boolean;
};

export function LimitsSettingsCard({ store, onChange, canWrite, shopperAddressKnown }: Props) {
  const renderFields = (shared: boolean) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {LIMIT_KEYS.filter((key) => Boolean(LIMIT_SETTINGS[key].shared) === shared).map((key) => {
        const { label, help, standard, max } = LIMIT_SETTINGS[key];
        return (
          <div key={key} className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            <label htmlFor={key} className="font-medium text-foreground">
              {label}
            </label>
            <input
              id={key}
              aria-describedby={`${key}_help`}
              disabled={!canWrite}
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={max}
              value={store[key] ?? String(standard)}
              onChange={(e) => onChange(key, e.target.value)}
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
            <p id={`${key}_help`}>
              {help} Standard: {standard.toLocaleString("en")}.
            </p>
          </div>
        );
      })}
    </div>
  );

  return (
    <section className={`${adminSurfaceClass} space-y-4 p-6`}>
      <h2 className="text-sm font-semibold">Limits per Shopper</h2>
      <p className="max-w-[68ch] text-xs leading-relaxed text-muted-foreground">
        Limits stop robots that place false orders or guess passwords. Every shopper has their own
        count, so one busy shopper cannot block the others. Raise a number before a campaign and
        save: it works at once.
      </p>
      {!shopperAddressKnown && (
        <AdminNotice>
          This server does not tell the shop which internet connection a shopper uses. So all your
          shoppers together share the numbers under &ldquo;More&rdquo;: keep them high. The person
          who runs your server can fix this. The steps are in the runbook, under &ldquo;Shopper
          addresses&rdquo;.
        </AdminNotice>
      )}
      {renderFields(false)}
      {/* The browser cannot point at a wrong number inside a closed part, so open it first. */}
      <details
        onInvalidCapture={(e) => {
          e.currentTarget.open = true;
        }}
        className="border-t border-border/70 pt-1"
      >
        <summary className="cursor-pointer py-3 text-xs font-medium text-foreground underline underline-offset-4">
          More: limits for one internet connection
        </summary>
        <div className="mt-1 space-y-4">
          <p className="max-w-[68ch] text-xs leading-relaxed text-muted-foreground">
            Phone companies put many customers behind one internet connection, so these numbers are
            high. When one is reached, everybody on that connection has to wait. Shoppers whose
            browser blocks cookies share one tenth of it.
          </p>
          {renderFields(true)}
        </div>
      </details>
    </section>
  );
}
