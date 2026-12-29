"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background px-4 text-center text-foreground">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
        Something went wrong
      </p>
      <h1 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">
        Sorry, this page couldn&apos;t load.
      </h1>
      <p className="mt-2 max-w-[42ch] text-sm text-muted-foreground">
        Please try again in a moment, or reach out to our team if the issue continues.
      </p>
      {error.digest && (
        <p className="mt-3 font-mono text-xs text-muted-foreground">
          Reference: {error.digest}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
        >
          Try again
        </button>
        <Link
          href="/pages/contact"
          className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
        >
          Get help
        </Link>
        <Link
          href="/"
          className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
