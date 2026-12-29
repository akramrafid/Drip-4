import * as React from "react";

export const DRIP4_OUTER_D_PATH =
  "M0 0H47A47 47 0 0 1 47 94V82.5A35.5 35.5 0 0 0 47 11.5H11.5V82.5H35V94H0V0Z";

export const DRIP4_INNER_4_PATH =
  "M23.5 24H35V47H47V35H58.5V47H64.5V58.5H58.5V92.57A47 47 0 0 1 47 94V58.5H23.5V24Z";

export function Drip4Mark({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 94 94"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* Outer geometric D frame with bottom-center architectural cut */}
      <path d={DRIP4_OUTER_D_PATH} fill="currentColor" />
      {/* Nested architectural 4 integrated flush into the lower-right D curve */}
      <path d={DRIP4_INNER_4_PATH} fill="currentColor" />
    </svg>
  );
}

export function Drip4Logo({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <span className={`inline-flex items-center gap-2.5 text-foreground ${className}`}>
        <Drip4Mark className="size-7 shrink-0" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.28em] leading-none">
          DRIP 4
        </span>
      </span>
    );
  }

  return (
    <span className={`inline-flex flex-col items-center gap-1 text-foreground ${className}`}>
      <Drip4Mark className="size-7 sm:size-8" />
      <span className="pl-[0.28em] text-[9px] font-semibold uppercase leading-none tracking-[0.28em] sm:text-[10px]">
        DRIP 4
      </span>
    </span>
  );
}
