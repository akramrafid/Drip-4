"use client";

import * as React from "react";
import { Check, ShoppingBag } from "lucide-react";
import ClothingRailHero from "@/components/ui/product-rail-gallery";
import type { RailGarment } from "@/components/ui/product-rail-gallery";
import { SiteHeader, type BagLineItem } from "@/components/site-header";
import {
  DRIP4_CATALOG,
  formatBDT,
  GARMENT_SIZES,
  STORE_CATEGORIES,
  type CategoryId,
  type GarmentSize,
  type StoreGarment,
} from "@/lib/catalog";

export const RAIL_DEMO_ITEMS: RailGarment[] = DRIP4_CATALOG;

function DetailPurchaseControls({
  garment,
  onAddToBag,
  onOpenBag,
}: {
  garment: StoreGarment;
  onAddToBag: (garment: StoreGarment, size: GarmentSize) => void;
  onOpenBag: () => void;
}) {
  const [size, setSize] = React.useState<GarmentSize>("L");
  const [addedKey, setAddedKey] = React.useState<string | null>(null);
  const currentKey = `${garment.id}::${size}`;
  const justAdded = addedKey === currentKey;

  const handleAdd = () => {
    onAddToBag(garment, size);
    setAddedKey(currentKey);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Select size
        </span>
        <span className="text-xs font-medium tabular-nums text-foreground">
          {formatBDT(garment.price)}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Choose garment size"
        className="grid grid-cols-4 gap-2"
      >
        {(garment.sizes ?? GARMENT_SIZES).map((option) => {
          const selected = size === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setSize(option)}
              className={`h-9 rounded-full border text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                selected
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-foreground hover:border-foreground/50 hover:bg-muted/50"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background shadow-sm outline-none transition-[transform,opacity] hover:opacity-92 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {justAdded ? (
            <>
              <Check className="size-4" strokeWidth={1.8} />
              <span>Added · Size {size}</span>
            </>
          ) : (
            <>
              <ShoppingBag className="size-4" strokeWidth={1.6} />
              <span>Add to Bag</span>
              <span className="tabular-nums opacity-75">· {formatBDT(garment.price)}</span>
            </>
          )}
        </button>

        {justAdded && (
          <button
            type="button"
            onClick={onOpenBag}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-border px-4 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            View bag
          </button>
        )}
      </div>
    </div>
  );
}

export default function ClothingRailHeroDemo({ autoplay = true }: { autoplay?: boolean }) {
  const [activeCategory, setActiveCategory] = React.useState<CategoryId>("all");
  const [bagItems, setBagItems] = React.useState<BagLineItem[]>([]);
  const [bagOpen, setBagOpen] = React.useState(false);
  const [requestedItemId, setRequestedItemId] = React.useState<string | null>(null);

  const visibleItems = React.useMemo(() => {
    if (activeCategory === "all") return DRIP4_CATALOG;
    return DRIP4_CATALOG.filter((item) => item.category === activeCategory);
  }, [activeCategory]);

  const activeCategoryLabel = React.useMemo(() => {
    if (activeCategory === "all") return null;
    return STORE_CATEGORIES.find((c) => c.id === activeCategory)?.label ?? null;
  }, [activeCategory]);

  const handleAddToBag = React.useCallback((garment: StoreGarment, size: GarmentSize) => {
    const key = `${garment.id}::${size}`;
    setBagItems((prev) => {
      const existing = prev.find((line) => line.key === key);
      if (existing) {
        return prev.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...prev, { key, garment, size, quantity: 1 }];
    });
  }, []);

  const handleUpdateQuantity = React.useCallback((key: string, delta: number) => {
    setBagItems((prev) =>
      prev
        .map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + delta } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }, []);

  const handleRemoveItem = React.useCallback((key: string) => {
    setBagItems((prev) => prev.filter((line) => line.key !== key));
  }, []);

  const handleClearBag = React.useCallback(() => {
    setBagItems([]);
  }, []);

  const handleOpenGarmentById = React.useCallback((id: string) => {
    setRequestedItemId(id);
  }, []);

  return (
    <div id="top" data-rail-demo className="flex min-h-svh w-full flex-col bg-background text-foreground">
      <SiteHeader
        catalog={DRIP4_CATALOG}
        activeCategory={activeCategory}
        onCategoryChange={(cat) => {
          setRequestedItemId(null);
          setActiveCategory(cat);
        }}
        onSelectGarment={handleOpenGarmentById}
        bagItems={bagItems}
        bagOpen={bagOpen}
        onBagOpenChange={setBagOpen}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearBag={handleClearBag}
      />

      <main className="flex flex-1 items-center justify-center">
        <ClothingRailHero
          items={visibleItems}
          hanger="none"
          heading={
            activeCategoryLabel
              ? `${activeCategoryLabel} on the rail.`
              : "A clothing rail you can handle, right on the page."
          }
          caption="Brush along the rail, slide a hanger, lift a piece to inspect the back & lookbook."
          autoplay={autoplay}
          openItemId={requestedItemId}
          onOpenChange={(idx) => {
            if (idx === null) setRequestedItemId(null);
          }}
          renderDetailAction={(item, closeDetail) => {
            const storeItem = DRIP4_CATALOG.find((entry) => entry.id === item.id);
            if (!storeItem) return null;
            return (
              <DetailPurchaseControls
                garment={storeItem}
                onAddToBag={handleAddToBag}
                onOpenBag={() => {
                  closeDetail();
                  setRequestedItemId(null);
                  setBagOpen(true);
                }}
              />
            );
          }}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const first = visibleItems[0];
                  if (first) setRequestedItemId(first.id);
                }}
                className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background shadow-sm outline-none transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
              >
                Shop the edit
              </button>
              {activeCategory !== "all" && (
                <button
                  type="button"
                  onClick={() => setActiveCategory("all")}
                  className="rounded-full border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  View all 6 pieces
                </button>
              )}
            </div>
          }
        />
      </main>
    </div>
  );
}
