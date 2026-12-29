export default function Loading() {
  return (
    <div className="flex min-h-[60svh] items-center justify-center px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="size-6 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground" />
        <p className="text-xs text-muted-foreground">Loading DRIP 4…</p>
      </div>
    </div>
  );
}
