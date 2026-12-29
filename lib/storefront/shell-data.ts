import {
  getStoreSettingsMap,
  listAllCategories,
  listCategoryProductCounts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import {
  getActiveShippingZones,
  getEnabledPaymentMethods,
} from "@/lib/domain/orders-service";

export interface StorefrontDeliverySummary {
  dhakaRateMinor: number | null;
  dhakaDays: string | null;
  dhakaFreeOverMinor: number | null;
  outsideRateMinor: number | null;
  outsideDays: string | null;
  outsideFreeOverMinor: number | null;
  hasPickup: boolean;
  codEnabled: boolean;
  returnWindowDays: number;
  minDeliveryMinor: number;
  topBarText: string;
}

export interface StorefrontContactInfo {
  email: string;
  phone: string;
  whatsapp: string;
  hours: string;
  address: string;
  social: {
    facebook: string;
    instagram: string;
    tiktok: string;
    youtube: string;
  };
}

/**
 * Slim shell payload shared by StoreShell (header, footer, delivery bar).
 * Intentionally does NOT load or serialize the full product catalog (Task 5.7).
 */
export function getStorefrontShellData() {
  const countByCatId = listCategoryProductCounts();
  const rawCategories = listAllCategories().filter((c) => c.isVisible);
  let totalPublishedCount = 0;
  const categories = rawCategories.map((c) => {
    const count = countByCatId.get(c.id) ?? 0;
    totalPublishedCount += count;
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      count,
      imageUrl: c.imageUrl,
      intro: c.intro,
    };
  });

  const settings = getStoreSettingsMap();
  const footerPages = listPublishedFooterPages();
  const zones = getActiveShippingZones();
  const enabledPayments = getEnabledPaymentMethods();

  const dhakaZone = zones.find((z) => z.code === "dhaka_metro");
  const outsideZone = zones.find((z) => z.code === "outside_dhaka");
  const pickupZone = zones.find((z) => z.code === "store_pickup");
  const codEnabled = enabledPayments.some((p) => p.code === "cod");
  const returnWindowDays = Math.max(1, Number(settings.return_window_days || 7) || 7);

  const deliveryZones = zones.filter((z) => z.methodType !== "local_pickup");
  const minDeliveryMinor =
    deliveryZones.length > 0
      ? Math.min(...deliveryZones.map((z) => z.rateMinor))
      : 0;

  const topBarParts: string[] = [];
  if (dhakaZone) topBarParts.push(`Dhaka ${formatMoneyMinor(dhakaZone.rateMinor)}`);
  if (outsideZone) topBarParts.push(`Outside Dhaka ${formatMoneyMinor(outsideZone.rateMinor)}`);
  if (codEnabled) topBarParts.push("Cash on delivery");
  const computedTopBar = topBarParts.join(" · ");

  const deliverySummary: StorefrontDeliverySummary = {
    dhakaRateMinor: dhakaZone?.rateMinor ?? null,
    dhakaDays: dhakaZone?.estimatedDays ?? null,
    dhakaFreeOverMinor: dhakaZone?.freeShippingThresholdMinor ?? null,
    outsideRateMinor: outsideZone?.rateMinor ?? null,
    outsideDays: outsideZone?.estimatedDays ?? null,
    outsideFreeOverMinor: outsideZone?.freeShippingThresholdMinor ?? null,
    hasPickup: Boolean(pickupZone),
    codEnabled,
    returnWindowDays,
    minDeliveryMinor,
    topBarText: settings.announcement_bar?.trim() || computedTopBar,
  };

  const contact: StorefrontContactInfo = {
    email: settings.contact_email?.trim() || "",
    phone: settings.support_phone?.trim() || "",
    whatsapp: settings.whatsapp_number?.trim() || "",
    hours: settings.support_hours?.trim() || "",
    address: settings.business_address?.trim() || "",
    social: {
      facebook: settings.social_facebook?.trim() || "",
      instagram: settings.social_instagram?.trim() || "",
      tiktok: settings.social_tiktok?.trim() || "",
      youtube: settings.social_youtube?.trim() || "",
    },
  };

  return {
    categories,
    totalPublishedCount,
    settings,
    footerPages,
    deliverySummary,
    contact,
    enabledPaymentNames: enabledPayments.map((p) => p.name),
  };
}
