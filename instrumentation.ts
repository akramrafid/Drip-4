export async function register() {
  // Skip strict production env validation during `next build` static generation phase
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateRuntimeEnv } = await import("@/lib/env");
    validateRuntimeEnv();
  }
}
