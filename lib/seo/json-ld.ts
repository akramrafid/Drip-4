/**
 * Safely serializes JSON-LD structured data for embedding inside a `<script type="application/ld+json">` tag.
 * Escapes `<` to `\u003c` so user/catalog strings containing `</script>` cannot break out of the script element.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
