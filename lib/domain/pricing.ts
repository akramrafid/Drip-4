import { parseDhakaBoundaryDate } from "./dates";
import { calcPercentBps, extractInclusiveTaxMinor } from "./money";

export interface PricingProductInput {
  basePriceMinor: number;
  salePriceMinor?: number | null;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
}

export interface PricingLineInput {
  variantId: string;
  unitPriceMinor: number;
  quantity: number;
}

export interface ShippingZoneConfig {
  id: string;
  code: string;
  name: string;
  methodType: string;
  rateMinor: number;
  freeShippingThresholdMinor: number | null;
  estimatedDays: string;
  isActive: boolean;
}

export interface TaxConfigInput {
  enabled: boolean;
  mode: "inclusive" | "exclusive";
  rateBps: number;
  applyToShipping: boolean;
  label: string;
}

export interface CouponInput {
  code: string;
  type: "percentage" | "fixed_cart" | "free_shipping";
  value: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  usageLimit: number | null;
  usageCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
}

export interface AuthoritativeTotals {
  subtotalMinor: number;
  discountMinor: number;
  loyaltyDiscountMinor: number;
  shippingMinor: number;
  taxMinor: number;
  giftCardMinor: number;
  preGiftCardTotalMinor: number;
  totalMinor: number;
  taxIncludedInPrice: boolean;
  freeShippingApplied: boolean;
  couponCodeApplied: string | null;
}

export function getEffectiveProductPriceMinor(
  product: PricingProductInput,
  now = new Date(),
): number {
  const sale = product.salePriceMinor;
  if (sale === null || sale === undefined || sale <= 0 || sale >= product.basePriceMinor) {
    return product.basePriceMinor;
  }
  const startsAt = parseDhakaBoundaryDate(product.saleStartsAt, "start");
  if (startsAt && startsAt > now) {
    return product.basePriceMinor;
  }
  const endsAt = parseDhakaBoundaryDate(product.saleEndsAt, "end");
  if (endsAt && endsAt < now) {
    return product.basePriceMinor;
  }
  return sale;
}

export function resolveProductPricing(
  product: PricingProductInput,
  now = new Date(),
): {
  effectivePriceMinor: number;
  isOnSale: boolean;
  compareAtPriceMinor: number | null;
} {
  const effectivePriceMinor = getEffectiveProductPriceMinor(product, now);
  const isOnSale = effectivePriceMinor < product.basePriceMinor;
  return {
    effectivePriceMinor,
    isOnSale,
    compareAtPriceMinor: isOnSale ? product.basePriceMinor : null,
  };
}

export function getEffectiveVariantPriceMinor(
  product: PricingProductInput,
  variantPriceMinor: number | null | undefined,
  now = new Date(),
): number {
  if (variantPriceMinor !== null && variantPriceMinor !== undefined && variantPriceMinor > 0) {
    return variantPriceMinor;
  }
  return getEffectiveProductPriceMinor(product, now);
}

export function validateCouponEligibility(
  coupon: CouponInput,
  subtotalMinor: number,
  now = new Date(),
): { valid: boolean; reason?: string } {
  if (!coupon.isActive) return { valid: false, reason: "Coupon is inactive." };
  const startsAt = parseDhakaBoundaryDate(coupon.startsAt, "start");
  if (startsAt && startsAt > now) {
    return { valid: false, reason: "Coupon is not active yet." };
  }
  const expiresAt = parseDhakaBoundaryDate(coupon.expiresAt, "end");
  if (expiresAt && expiresAt < now) {
    return { valid: false, reason: "Coupon has expired." };
  }
  if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, reason: "Coupon usage limit reached." };
  }
  if (subtotalMinor < coupon.minOrderMinor) {
    return { valid: false, reason: "Order does not meet coupon minimum spend." };
  }
  return { valid: true };
}

export function calculateAuthoritativeTotals(params: {
  lines: PricingLineInput[];
  shippingZone: ShippingZoneConfig;
  tax: TaxConfigInput;
  coupon?: CouponInput | null;
  couponEligibleSubtotalMinor?: number;
  loyaltyDiscountMinor?: number;
  giftCardBalanceMinor?: number;
  now?: Date;
}): AuthoritativeTotals {
  const now = params.now ?? new Date();
  const subtotalMinor = params.lines.reduce((sum, line) => {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(`Invalid quantity for variant ${line.variantId}`);
    }
    if (!Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor < 0) {
      throw new Error(`Invalid unit price for variant ${line.variantId}`);
    }
    return sum + line.unitPriceMinor * line.quantity;
  }, 0);

  let discountMinor = 0;
  let couponFreeShipping = false;
  let couponCodeApplied: string | null = null;

  if (params.coupon) {
    const check = validateCouponEligibility(params.coupon, subtotalMinor, now);
    if (!check.valid) {
      throw new Error(check.reason || "Coupon is invalid.");
    }
    const eligibleBase =
      params.couponEligibleSubtotalMinor !== undefined
        ? Math.min(subtotalMinor, Math.max(0, params.couponEligibleSubtotalMinor))
        : subtotalMinor;
    couponCodeApplied = params.coupon.code;
    if (params.coupon.type === "percentage") {
      discountMinor = calcPercentBps(eligibleBase, params.coupon.value);
    } else if (params.coupon.type === "fixed_cart") {
      discountMinor = params.coupon.value;
    } else if (params.coupon.type === "free_shipping") {
      couponFreeShipping = true;
    }
    if (
      params.coupon.maxDiscountMinor !== null &&
      discountMinor > params.coupon.maxDiscountMinor
    ) {
      discountMinor = params.coupon.maxDiscountMinor;
    }
    discountMinor = Math.max(0, Math.min(discountMinor, eligibleBase));
  }

  // Deterministic promotion stacking priority: 1) Coupon -> 2) Loyalty Points -> 3) Gift Card tender
  const afterCouponSubtotal = Math.max(0, subtotalMinor - discountMinor);
  const requestedLoyalty = Math.max(0, Math.trunc(params.loyaltyDiscountMinor ?? 0));
  const loyaltyDiscountMinor = Math.min(requestedLoyalty, afterCouponSubtotal);
  const discountedSubtotal = Math.max(0, afterCouponSubtotal - loyaltyDiscountMinor);

  let shippingMinor = params.shippingZone.rateMinor;
  let freeShippingApplied = false;
  if (params.shippingZone.methodType === "local_pickup") {
    shippingMinor = 0;
  } else if (couponFreeShipping) {
    shippingMinor = 0;
    freeShippingApplied = true;
  } else if (
    params.shippingZone.freeShippingThresholdMinor !== null &&
    discountedSubtotal >= params.shippingZone.freeShippingThresholdMinor
  ) {
    shippingMinor = 0;
    freeShippingApplied = true;
  }

  let taxMinor = 0;
  let preGiftCardTotalMinor = discountedSubtotal + shippingMinor;
  const taxIncludedInPrice = params.tax.mode === "inclusive";

  if (params.tax.enabled && params.tax.rateBps > 0) {
    const taxableBase =
      discountedSubtotal + (params.tax.applyToShipping ? shippingMinor : 0);
    if (params.tax.mode === "exclusive") {
      taxMinor = calcPercentBps(taxableBase, params.tax.rateBps);
      preGiftCardTotalMinor = discountedSubtotal + shippingMinor + taxMinor;
    } else {
      taxMinor = extractInclusiveTaxMinor(taxableBase, params.tax.rateBps);
      preGiftCardTotalMinor = discountedSubtotal + shippingMinor;
    }
  }

  const availableGiftCard = Math.max(0, Math.trunc(params.giftCardBalanceMinor ?? 0));
  const giftCardMinor = Math.min(availableGiftCard, preGiftCardTotalMinor);
  const totalMinor = Math.max(0, preGiftCardTotalMinor - giftCardMinor);

  return {
    subtotalMinor,
    discountMinor,
    loyaltyDiscountMinor,
    shippingMinor,
    taxMinor,
    giftCardMinor,
    preGiftCardTotalMinor,
    totalMinor,
    taxIncludedInPrice,
    freeShippingApplied,
    couponCodeApplied,
  };
}
