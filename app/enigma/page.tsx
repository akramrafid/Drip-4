import type { Metadata } from "next";
import { Suspense } from "react";
import {
  EnigmaInventoryPreview,
  type InventoryBreakdownData,
} from "@/components/enigma-inventory-preview";
import {
  getCachedPublishedProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export const metadata: Metadata = {
  title: "Enigma Kit Preview",
  description: "Live DRIP 4 inventory rendered with Enigma Kit CompactBreakdown in light and dark mode.",
  robots: { index: false, follow: false },
};

async function EnigmaInventoryLoader() {
  const [products, shell] = await Promise.all([
    getCachedPublishedProducts(),
    getCachedStorefrontShellData(),
  ]);

  const data: InventoryBreakdownData = {
    categoryCount: shell.categories.length,
    productCount: products.length,
    byMetric: {
      units: {
        totalLabel: "units in stock",
        items: products.map((p) => ({
          id: p.id,
          label: p.name,
          value: p.totalStock,
        })),
      },
      value: {
        totalLabel: "retail stock value",
        items: products.map((p) => {
          const totalMinor = p.variants.reduce(
            (sum, v) => sum + (v.isActive ? Math.max(0, v.stockQuantity) * v.priceMinor : 0),
            0,
          );
          return {
            id: p.id,
            label: p.name,
            value: Math.round(totalMinor / 100),
          };
        }),
      },
      variants: {
        totalLabel: "active size SKUs",
        items: products.map((p) => ({
          id: p.id,
          label: p.name,
          value: p.variants.filter((v) => v.isActive && v.inStock).length,
        })),
      },
    },
  };

  return <EnigmaInventoryPreview data={data} />;
}

export default function EnigmaPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "100svh",
            display: "grid",
            placeItems: "center",
            background: "var(--ds-page)",
            color: "var(--ds-muted)",
            fontFamily: "var(--ds-font)",
            fontSize: "var(--ds-text-md)",
          }}
        >
          Loading live inventory…
        </div>
      }
    >
      <EnigmaInventoryLoader />
    </Suspense>
  );
}
