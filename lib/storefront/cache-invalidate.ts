import { revalidateTag } from "next/cache";

/**
 * Invalidates the Next.js `"use cache"` storefront catalog tag immediately after an admin save.
 * Safe to invoke from CLI scripts and Vitest where no Next.js request context exists.
 */
export function revalidateCatalogCache(): void {
  try {
    revalidateTag("catalog", { expire: 0 });
  } catch {
    // Ignore outside Next.js server runtime (unit tests / seed scripts)
  }
}
