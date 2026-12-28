import { describe, expect, it } from "vitest";
import { formatMoneyMinor, majorToMinor } from "@/lib/domain/money";
import {
  calculateAuthoritativeTotals,
  getEffectiveProductPriceMinor,
  type ShippingZoneConfig,
  type TaxConfigInput,
} from "@/lib/domain/pricing";

const dhakaZone: ShippingZoneConfig = {
  id: "zone_dhaka_metro",
  code: "dhaka_metro",
  name: "Inside Dhaka",
  methodType: "flat_rate",
  rateMinor: 8000, // ৳80
  freeShippingThresholdMinor: 300000, // ৳3,000
  estimatedDays: "1-2 business days",
  isActive: true,
};

const pickupZone: ShippingZoneConfig = {
  id: "zone_store_pickup",
  code: "store_pickup",
  name: "Studio Pickup",
  methodType: "local_pickup",
  rateMinor: 8000,
  freeShippingThresholdMinor: null,
  estimatedDays: "24 hours",
  isActive: true,
};

const zeroTax: TaxConfigInput = {
  enabled: false,
  mode: "inclusive",
  rateBps: 0,
  applyToShipping: false,
  label: "VAT",
};

describe("Money & Authoritative Pricing Engine", () => {
  it("converts and formats integer paisa without float drift", () => {
    expect(majorToMinor(999)).toBe(99900);
    expect(majorToMinor(1700)).toBe(170000);
    expect(formatMoneyMinor(99900)).toBe("৳999");
    expect(formatMoneyMinor(170000)).toBe("৳1,700");
    expect(formatMoneyMinor(99950)).toBe("৳999.50");
  });

  it("applies scheduled sale pricing only within active window", () => {
    const product = {
      basePriceMinor: 170000,
      salePriceMinor: 149900,
      saleStartsAt: "2026-12-01T00:00:00.000Z",
      saleEndsAt: "2026-12-31T23:59:59.000Z",
    };
    expect(getEffectiveProductPriceMinor(product, new Date("2026-12-15T12:00:00.000Z"))).toBe(
      149900,
    );
    expect(getEffectiveProductPriceMinor(product, new Date("2027-01-05T00:00:00.000Z"))).toBe(
      170000,
    );
  });

  it("calculates flat shipping, free-shipping threshold, and local pickup", () => {
    const normal = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 99900, quantity: 1 }],
      shippingZone: dhakaZone,
      tax: zeroTax,
    });
    expect(normal.subtotalMinor).toBe(99900);
    expect(normal.shippingMinor).toBe(8000);
    expect(normal.totalMinor).toBe(107900);
    expect(normal.freeShippingApplied).toBe(false);

    const freeThreshold = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 170000, quantity: 2 }],
      shippingZone: dhakaZone,
      tax: zeroTax,
    });
    expect(freeThreshold.shippingMinor).toBe(0);
    expect(freeThreshold.freeShippingApplied).toBe(true);
    expect(freeThreshold.totalMinor).toBe(340000);

    const pickup = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 99900, quantity: 1 }],
      shippingZone: pickupZone,
      tax: zeroTax,
    });
    expect(pickup.shippingMinor).toBe(0);
    expect(pickup.totalMinor).toBe(99900);
  });

  it("computes exclusive and inclusive VAT accurately in integer paisa", () => {
    const exclusiveTax: TaxConfigInput = {
      enabled: true,
      mode: "exclusive",
      rateBps: 750, // 7.5%
      applyToShipping: false,
      label: "VAT",
    };
    const resExcl = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 100000, quantity: 1 }],
      shippingZone: dhakaZone,
      tax: exclusiveTax,
    });
    expect(resExcl.taxMinor).toBe(7500);
    expect(resExcl.totalMinor).toBe(115500);

    const inclusiveTax: TaxConfigInput = {
      enabled: true,
      mode: "inclusive",
      rateBps: 500, // 5% included
      applyToShipping: false,
      label: "VAT",
    };
    const resIncl = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 105000, quantity: 1 }],
      shippingZone: dhakaZone,
      tax: inclusiveTax,
    });
    expect(resIncl.taxMinor).toBe(5000);
    expect(resIncl.totalMinor).toBe(113000);
  });

  it("enforces coupon caps, minimums, and expiry", () => {
    const valid = calculateAuthoritativeTotals({
      lines: [{ variantId: "v1", unitPriceMinor: 170000, quantity: 2 }],
      shippingZone: dhakaZone,
      tax: zeroTax,
      coupon: {
        code: "DRIP10",
        type: "percentage",
        value: 1000, // 10%
        minOrderMinor: 100000,
        maxDiscountMinor: 25000, // cap ৳250
        usageLimit: 10,
        usageCount: 1,
        startsAt: null,
        expiresAt: "2099-01-01T00:00:00.000Z",
        isActive: true,
      },
    });
    expect(valid.discountMinor).toBe(25000);
    expect(valid.totalMinor).toBe(315000);

    expect(() =>
      calculateAuthoritativeTotals({
        lines: [{ variantId: "v1", unitPriceMinor: 99900, quantity: 1 }],
        shippingZone: dhakaZone,
        tax: zeroTax,
        coupon: {
          code: "EXPIRED",
          type: "fixed_cart",
          value: 10000,
          minOrderMinor: 0,
          maxDiscountMinor: null,
          usageLimit: null,
          usageCount: 0,
          startsAt: null,
          expiresAt: "2020-01-01T00:00:00.000Z",
          isActive: true,
        },
      }),
    ).toThrow(/expired/i);
  });
});
