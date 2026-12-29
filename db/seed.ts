import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, runMigrations } from "./index";
import * as schema from "./schema";
import { DRIP4_CATALOG, STORE_CATEGORIES } from "@/lib/catalog";
import { FORBIDDEN_DEFAULT_PASSWORD } from "@/lib/domain/auth";
import { hashPassword } from "@/lib/domain/password";

function nowIso() {
  return new Date().toISOString();
}

export function seedDatabase(options?: {
  ownerEmail?: string;
  ownerPassword?: string;
  mustChangePassword?: boolean;
}) {
  const db = getDb();
  runMigrations(db);
  const now = nowIso();

  // 1. Seed store owner account ONLY when explicitly provided via options or env vars (never with a weak/default password)
  const rawEmail = (options?.ownerEmail ?? process.env.SEED_OWNER_EMAIL ?? "").trim().toLowerCase();
  const rawPassword = (options?.ownerPassword ?? process.env.SEED_OWNER_PASSWORD ?? "").trim();
  let ownerId: string | null = null;
  let ownerEmail: string | null = null;

  if (rawEmail || rawPassword) {
    if (!rawEmail || !rawEmail.includes("@")) {
      throw new Error("SEED_OWNER_EMAIL must be a valid email address.");
    }
    if (rawPassword.length < 12) {
      throw new Error("SEED_OWNER_PASSWORD must be at least 12 characters.");
    }
    if (rawPassword === FORBIDDEN_DEFAULT_PASSWORD) {
      throw new Error(
        "The old default password is forbidden. Set a unique SEED_OWNER_PASSWORD of 12+ characters.",
      );
    }

    const existingOwner = db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, rawEmail))
      .get();

    if (!existingOwner) {
      ownerId = crypto.randomUUID();
      db.insert(schema.users)
        .values({
          id: ownerId,
          email: rawEmail,
          passwordHash: hashPassword(rawPassword),
          fullName: "DRIP 4 Owner",
          phone: null,
          role: "owner",
          isActive: true,
          mustChangePassword: options?.mustChangePassword ?? false,
          failedLogins: 0,
          lockedUntil: null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    } else {
      ownerId = existingOwner.id;
    }
    ownerEmail = rawEmail;
  }

  // 2. Seed categories (idempotent by slug)
  const catIdBySlug = new Map<string, string>();
  const categoryMeta: Record<
    string,
    { intro: string; body: string; imageUrl: string; seoTitle: string; seoDescription: string }
  > = {
    hoodies: {
      intro:
        "Streetwear hoodies from Dhaka, made to be noticed. Pick the heavyweight chocolate fleece hoodie with a 4 stitched on the back, or the black Bredrin hoodie with red shoulder panels and a front pocket. Sizes S to XL. Order today and pay cash on delivery.",
      body:
        "Every DRIP 4 hoodie is cut for an easy, structured streetwear drape. Choose the Chocolate Hoodie for heavyweight fleece, a rolled raw-edge hem, and tonal stitched back 4 detailing, or the Bredrin Black Hoodie for crisp red shoulder panels and a kangaroo pocket. All hoodies ship from Dhaka in sizes S to XL with cash on delivery across Bangladesh and size exchanges available after delivery.",
      imageUrl: "/lookbook/chocolate-hoodie-back.jpeg",
      seoTitle: "Streetwear Hoodies in Bangladesh | DRIP 4",
      seoDescription:
        "Streetwear hoodies with bold prints and stitched details, sizes S to XL. From {minPrice}, with cash on delivery in Bangladesh.",
    },
    "full-sleeves": {
      intro:
        "Boxy full sleeve tees with one strong idea: the word Adrenaline in flowing script down both arms. Choose black with white print or off-white with black print. Wear one alone or layer it under a hoodie. Sizes S to XL, with cash on delivery.",
      body:
        "Our Adrenaline full sleeve tees pair a boxy streetwear silhouette with high-contrast gothic calligraphy running down both sleeves. Available in jet black and warm off-white, they work on their own in mild weather or layered under an open hoodie or sweater. Every size from S to XL ships nationwide with cash on delivery.",
      imageUrl: "/lookbook/black-full-sleeve-front.jpeg",
      seoTitle: "Full Sleeve T-Shirts in Bangladesh | DRIP 4",
      seoDescription:
        "Boxy full sleeve tees with Adrenaline script down both sleeves, in black and off-white. From {minPrice}, cash on delivery.",
    },
    knitwear: {
      intro:
        "Chunky ribbed pullovers for cool Dhaka evenings. Each sweater has raglan sleeves, a round neck and a small red embroidery above the left cuff. Pick cobalt blue or butter yellow. Sizes S to XL, delivered across Bangladesh with cash on delivery.",
      body:
        "Built with a chunky fisherman-ribbed knit and raglan shoulder seams, DRIP 4 pullover sweaters add real texture without bulk. Each piece is finished with subtle red cursive embroidery above the left cuff. Pick Cobalt Blue for a deep pop or Butter Yellow for warm contrast, in sizes S to XL with nationwide cash on delivery.",
      imageUrl: "/lookbook/blue-sweater-front.jpeg",
      seoTitle: "Chunky Knit Sweaters in Bangladesh | DRIP 4",
      seoDescription:
        "Chunky ribbed pullover sweaters in cobalt blue and butter yellow, sizes S to XL. From {minPrice}, with cash on delivery.",
    },
  };

  STORE_CATEGORIES.filter((c) => c.id !== "all").forEach((cat, idx) => {
    const existing = db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.slug, cat.id))
      .get();

    const meta = categoryMeta[cat.id];
    if (existing) {
      catIdBySlug.set(cat.id, existing.id);
    } else {
      const id = `cat_${cat.id}`;
      db.insert(schema.categories)
        .values({
          id,
          slug: cat.id,
          name: cat.label,
          description: meta?.intro ?? `DRIP 4 ${cat.label} collection`,
          intro: meta?.intro ?? null,
          body: meta?.body ?? null,
          imageUrl: meta?.imageUrl ?? null,
          seoTitle: meta?.seoTitle ?? null,
          seoDescription: meta?.seoDescription ?? null,
          sortOrder: idx + 1,
          isVisible: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      catIdBySlug.set(cat.id, id);
    }
  });

  const variantColorBySlug: Record<string, string> = {
    "black-full-sleeve": "Black",
    "white-full-sleeve": "Off-white",
    "chocolate-hoodie": "Chocolate",
    "bredrin-black-hoodie": "Black and red",
    "blue-pullover-sweater": "Cobalt blue",
    "yellow-pullover-sweater": "Butter yellow",
  };
  const styleGroupBySlug: Record<string, string> = {
    "black-full-sleeve": "adrenaline-full-sleeve",
    "white-full-sleeve": "adrenaline-full-sleeve",
    "blue-pullover-sweater": "chunky-pullover-sweater",
    "yellow-pullover-sweater": "chunky-pullover-sweater",
  };
  const fitNoteBySlug: Record<string, string> = {
    "black-full-sleeve": "Boxy streetwear fit. Take your usual size, or size down for a closer fit.",
    "white-full-sleeve": "Boxy streetwear fit. Take your usual size, or size down for a closer fit.",
    "chocolate-hoodie": "Relaxed, structured boxy fit with a rolled raw-edge hem.",
    "bredrin-black-hoodie": "Standard streetwear hoodie fit with a roomy front pocket.",
    "blue-pullover-sweater": "Relaxed raglan-sleeve knit fit that drapes cleanly over a tee.",
    "yellow-pullover-sweater": "Relaxed raglan-sleeve knit fit that drapes cleanly over a tee.",
  };

  // 3. Seed all 6 DRIP 4 garments, 24 size variants, and all 19 lookbook photos (idempotent)
  DRIP4_CATALOG.forEach((item, idx) => {
    const existingProduct = db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, item.id))
      .get();

    const categoryId = catIdBySlug.get(item.category)!;
    const productId = existingProduct?.id ?? `prod_${item.id}`;
    const basePriceMinor = Math.round(item.price * 100);

    if (!existingProduct) {
      db.insert(schema.products)
        .values({
          id: productId,
          slug: item.id,
          name: item.name,
          shortDescription: item.description ?? null,
          description: item.description ?? null,
          categoryId,
          garmentKind: item.kind ?? "tee",
          colorHex: item.color ?? "#141415",
          status: "published",
          featured: true,
          showOnRail: true,
          sortOrder: idx + 1,
          basePriceMinor,
          detailsJson: JSON.stringify(item.details ?? []),
          frontImage: item.image ?? null,
          backImage: item.backImage ?? null,
          sideImage: item.sideImage ?? null,
          fitNote: fitNoteBySlug[item.id] ?? null,
          styleGroup: styleGroupBySlug[item.id] ?? null,
          seoTitle: `${item.name} | DRIP 4`,
          seoDescription: item.description ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      // Seed lookbook media
      (item.gallery ?? []).forEach((photo, mIdx) => {
        db.insert(schema.productMedia)
          .values({
            id: `media_${item.id}_${mIdx + 1}`,
            productId,
            url: photo.src,
            alt: photo.alt,
            label: photo.label ?? null,
            kind: "lookbook",
            sortOrder: mIdx + 1,
            createdAt: now,
          })
          .run();
      });

      // Seed size variants S, M, L, XL with real starter inventory + audit ledger
      item.sizes.forEach((size) => {
        const sku = `D4-${item.id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)}-${size}`;
        const variantId = `var_${item.id}_${size.toLowerCase()}`;
        const initialStock = size === "L" || size === "M" ? 15 : 10;

        db.insert(schema.productVariants)
          .values({
            id: variantId,
            productId,
            sku,
            size,
            color: variantColorBySlug[item.id] ?? "Standard",
            priceMinor: null,
            stockQuantity: initialStock,
            lowStockThreshold: 4,
            allowBackorder: false,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .run();

        db.insert(schema.stockMovements)
          .values({
            id: crypto.randomUUID(),
            variantId,
            delta: initialStock,
            balanceAfter: initialStock,
            reason: "seed",
            referenceType: "seed",
            referenceId: productId,
            note: "Initial DRIP 4 catalog stock",
            actorUserId: ownerId ?? null,
            createdAt: now,
          })
          .run();
      });
    }
  });

  // 4. Seed admin-configurable Bangladesh Shipping Zones (editable in /admin)
  const defaultZones = [
    {
      id: "zone_dhaka_metro",
      code: "dhaka_metro",
      name: "Inside Dhaka",
      areasJson: JSON.stringify(["Dhaka", "Dhaka Metro", "Mirpur", "Dhanmondi", "Gulshan", "Banani", "Uttara", "Mohammadpur"]),
      methodType: "flat_rate",
      rateMinor: 8000, // ৳80
      freeShippingThresholdMinor: 300000, // Free over ৳3,000
      estimatedDays: "1-2 business days",
      instructions: "Standard Dhaka metro courier delivery.",
      sortOrder: 1,
    },
    {
      id: "zone_outside_dhaka",
      code: "outside_dhaka",
      name: "Outside Dhaka",
      areasJson: JSON.stringify(["*"]),
      methodType: "flat_rate",
      rateMinor: 15000, // ৳150
      freeShippingThresholdMinor: 400000, // Free over ৳4,000
      estimatedDays: "3-5 business days",
      instructions: "Nationwide courier delivery across all Bangladesh districts.",
      sortOrder: 2,
    },
    {
      id: "zone_store_pickup",
      code: "store_pickup",
      name: "Studio Pickup (Dhaka)",
      areasJson: JSON.stringify(["Dhaka"]),
      methodType: "local_pickup",
      rateMinor: 0,
      freeShippingThresholdMinor: null,
      estimatedDays: "Ready within 24 hours",
      instructions: "Collect your order directly from DRIP 4 Studio once confirmation is sent.",
      sortOrder: 3,
    },
  ];

  for (const zone of defaultZones) {
    const existing = db
      .select()
      .from(schema.shippingZones)
      .where(eq(schema.shippingZones.code, zone.code))
      .get();
    if (!existing) {
      db.insert(schema.shippingZones)
        .values({
          ...zone,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
  }

  // 5. Seed Tax Settings (0% VAT inclusive default — admin editable)
  const existingTax = db
    .select()
    .from(schema.taxSettings)
    .where(eq(schema.taxSettings.id, "default"))
    .get();
  if (!existingTax) {
    db.insert(schema.taxSettings)
      .values({
        id: "default",
        enabled: false,
        mode: "inclusive",
        rateBps: 0,
        applyToShipping: false,
        label: "VAT",
        updatedAt: now,
      })
      .run();
  }

  // 6. Seed Payment Methods (COD + Manual bKash/Nagad/Bank + SSLCommerz adapter ready)
  const defaultPayments = [
    {
      id: "pm_cod",
      code: "cod",
      name: "Cash on Delivery",
      description: "Pay in cash upon delivery to the courier.",
      instructions: "Keep exact change ready when the delivery rider arrives.",
      accountDetails: null,
      requiresReference: false,
      isEnabled: true,
      sandboxMode: false,
      sortOrder: 1,
    },
    {
      id: "pm_manual_bkash",
      code: "manual_bkash",
      name: "bKash (Manual Verification)",
      description: "Send payment via bKash and enter your TrxID for staff verification.",
      instructions: null,
      accountDetails: null,
      accountType: null,
      requiresReference: true,
      isEnabled: false,
      sandboxMode: false,
      sortOrder: 2,
    },
    {
      id: "pm_manual_nagad",
      code: "manual_nagad",
      name: "Nagad (Manual Verification)",
      description: "Send payment via Nagad and submit your Transaction ID for verification.",
      instructions: null,
      accountDetails: null,
      accountType: null,
      requiresReference: true,
      isEnabled: false,
      sandboxMode: false,
      sortOrder: 3,
    },
    {
      id: "pm_manual_bank",
      code: "manual_bank",
      name: "Bank Transfer (Manual Verification)",
      description: "Direct bank transfer verified by store staff before dispatch.",
      instructions: null,
      accountDetails: null,
      accountType: "bank",
      requiresReference: true,
      isEnabled: false,
      sandboxMode: false,
      sortOrder: 4,
    },
    {
      id: "pm_sslcommerz",
      code: "sslcommerz",
      name: "SSLCommerz (Card / MFS Gateway)",
      description: "Pay online with Visa, Mastercard, bKash, Nagad, or local bank via SSLCommerz.",
      instructions: null,
      accountDetails: null,
      accountType: null,
      requiresReference: false,
      isEnabled: false,
      sandboxMode: true,
      sortOrder: 5,
    },
  ];

  for (const pm of defaultPayments) {
    const existing = db
      .select()
      .from(schema.paymentMethods)
      .where(eq(schema.paymentMethods.code, pm.code))
      .get();
    if (!existing) {
      db.insert(schema.paymentMethods)
        .values({ ...pm, updatedAt: now })
        .run();
    }
  }

  // 7. Seed Store Settings (editable from Admin)
  const defaultSettings: Record<string, string> = {
    store_name: "DRIP 4",
    store_tagline: "A clothing rail you can handle, right on the page.",
    hero_caption: "Brush along the rail, slide a hanger, lift a piece to inspect the back & lookbook.",
    contact_email: "support@drip4.store",
    contact_phone: "+880 1700-000000",
    currency_code: "BDT",
    currency_symbol: "৳",
    announcement_bar: "",
    theme_preset: "gallery",
    return_window_days: "7",
    reservation_ttl_minutes: "15",
    unpaid_order_expiry_minutes: "30",
    cod_confirmation_mode: "all",
    cod_confirmation_min_minor: "0",
    cod_max_open_orders: "3",
    cod_outside_dhaka_advance_minor: "0",
    loyalty_earn_bdt_per_point: "100",
    loyalty_point_value_minor: "100",
    support_phone: "",
    whatsapp_number: "",
    support_hours: "",
    business_address: "",
    social_instagram: "",
    social_facebook: "",
  };

  for (const [key, value] of Object.entries(defaultSettings)) {
    const existing = db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.key, key))
      .get();
    if (!existing) {
      db.insert(schema.storeSettings).values({ key, value, updatedAt: now }).run();
    }
  }

  // 8. Seed Default CMS Pages (editable in Admin -> CMS Pages)
  const defaultPages = [
    {
      id: "page_about",
      slug: "about",
      title: "About DRIP 4",
      excerpt: "Dhaka-born heavy streetwear engineered for drape, structure, and longevity.",
      contentMarkdown: `# About DRIP 4

DRIP 4 is a contemporary streetwear house built around heavyweight fabrics, considered proportions, and tactile presentation.

## Our Philosophy
Every piece on the rail is produced in controlled batches with attention to fabric weight, boxy silhouette balance, and clean graphic placement.

## Studio & Quality
All garments are inspected in Dhaka before dispatch and packed in protective studio sleeves.`,
      sortOrder: 1,
    },
    {
      id: "page_shipping_returns",
      slug: "shipping-returns",
      title: "Shipping & Returns",
      excerpt: "Bangladesh delivery timelines, studio pickup, and our 7-day return & exchange policy.",
      contentMarkdown: `# Shipping & Returns

## Delivery Windows
- **Inside Dhaka**: 1–2 business days (Free over ৳3,000)
- **Outside Dhaka**: 3–5 business days nationwide (Free over ৳4,000)
- **Studio Pickup**: Ready within 24 hours once confirmation is sent

## Returns & Exchanges
Unworn items with original hang-tags may be requested for return or size exchange within **7 days** of delivery directly from your [Account](/account) page.`,
      sortOrder: 2,
    },
    {
      id: "page_faq",
      slug: "faq",
      title: "Frequently Asked Questions",
      excerpt: "Sizing guidance, care instructions, payment verification, and order tracking.",
      contentMarkdown: `# Frequently Asked Questions

## How do DRIP 4 garments fit?
Our hoodies, full sleeves, and pullovers feature a modern relaxed-to-boxy cut. Order your usual size for the intended drape, or size down for a closer fit.

## How does manual bKash / Nagad verification work?
Select bKash or Nagad at checkout, send the exact order total to the displayed merchant number, and enter your Transaction ID (TrxID). Our team verifies payments quickly and moves your order to dispatch.

## How can I track my order?
Visit the [Track Order](/orders/track) page with your order number (e.g. \`D4-YYYYMMDD-XXXX\`) and the phone number or email used at checkout.`,
      sortOrder: 3,
    },
    {
      id: "page_contact",
      slug: "contact",
      title: "Contact Studio",
      excerpt: "Reach DRIP 4 support for sizing help, order inquiries, or wholesale conversations.",
      contentMarkdown: `# Contact DRIP 4

Need help with sizing, an active shipment, or a manual payment reference?

- **Email**: support@drip4.store
- **Phone / WhatsApp**: +880 1700-000000
- **Hours**: Saturday – Thursday, 11:00 AM – 8:00 PM (BST)

Include your order number when writing about an existing purchase.`,
      sortOrder: 4,
    },
    {
      id: "page_privacy",
      slug: "privacy-policy",
      title: "Privacy Policy",
      excerpt: "How DRIP 4 handles order records, customer accounts, and data exports.",
      contentMarkdown: `# Privacy Policy

We collect only the contact, delivery, and order records required to fulfill your purchases, support returns, and improve store operations.

- Passwords are stored using salted scrypt cryptographic hashing.
- We never store raw payment card numbers or CVVs.
- Registered customers may download a copy of their personal account data anytime from the [Account](/account) page.`,
      sortOrder: 5,
    },
    {
      id: "page_terms",
      slug: "terms",
      title: "Terms of Service",
      excerpt: "Store terms covering pricing, inventory reservations, payments, and returns.",
      contentMarkdown: `# Terms of Service

All prices are listed in Bangladeshi Taka (BDT / ৳) and verified server-side at checkout. Inventory is deducted atomically upon order placement, and cancelled or refunded orders are reconciled transparently in our ledger.`,
      sortOrder: 6,
    },
  ];

  for (const page of defaultPages) {
    const existing = db
      .select()
      .from(schema.cmsPages)
      .where(eq(schema.cmsPages.slug, page.slug))
      .get();
    if (!existing) {
      db.insert(schema.cmsPages)
        .values({
          ...page,
          status: "published",
          showInFooter: true,
          seoTitle: `${page.title} — DRIP 4`,
          seoDescription: page.excerpt,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
  }

  // 9. Seed Notification Templates (editable in Admin -> Notifications)
  const defaultTemplates: {
    id: string;
    eventKey: string;
    channel: "email" | "sms";
    name: string;
    subject: string;
    bodyTemplate: string;
  }[] = [
    {
      id: "tpl_order_placed",
      eventKey: "order_placed",
      channel: "email",
      name: "Order Confirmation",
      subject: "DRIP 4 Order Confirmed — {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nThank you for your order {{orderNumber}} totaling {{totalFormatted}}.\nPayment method: {{paymentMethodName}} ({{paymentStatus}}).\nTrack your order anytime at {{trackUrl}}.\n\n— DRIP 4 Studio",
    },
    {
      id: "tpl_payment_confirmed",
      eventKey: "payment_confirmed",
      channel: "email",
      name: "Payment Verified",
      subject: "Payment Verified for {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nWe have verified your payment of {{totalFormatted}} for order {{orderNumber}}. Your garments are now being prepared for dispatch.\n\n— DRIP 4 Studio",
    },
    {
      id: "tpl_order_shipped",
      eventKey: "order_shipped",
      channel: "email",
      name: "Order Dispatched",
      subject: "Your DRIP 4 Order {{orderNumber}} Has Shipped",
      bodyTemplate:
        "Hi {{customerName}},\n\nYour order {{orderNumber}} has been dispatched via {{courierName}}.\nTracking Number: {{trackingNumber}}\nTrack progress at {{trackUrl}}.\n\n— DRIP 4 Studio",
    },
    {
      id: "tpl_order_refunded",
      eventKey: "order_refunded",
      channel: "email",
      name: "Refund Processed",
      subject: "Refund Issued for Order {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nA refund of {{refundAmountFormatted}} has been recorded for order {{orderNumber}}.\nReason: {{reason}}\n\n— DRIP 4 Studio",
    },
    {
      id: "tpl_return_updated",
      eventKey: "return_updated",
      channel: "email",
      name: "Return / Exchange Update",
      subject: "Return Request Update — {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nYour {{returnType}} request for order {{orderNumber}} is now marked as {{returnStatus}}.\nNote: {{resolutionNote}}\n\n— DRIP 4 Studio",
    },
    {
      id: "tpl_low_stock_alert",
      eventKey: "low_stock_alert",
      channel: "email",
      name: "Admin Low-Stock Alert",
      subject: "Low Stock Alert: {{sku}} ({{stockQuantity}} left)",
      bodyTemplate:
        "Inventory alert for DRIP 4:\nSKU {{sku}} ({{productName}} · Size {{size}}) has reached {{stockQuantity}} remaining units (threshold: {{lowStockThreshold}}).",
    },
    {
      id: "tpl_order_confirmed_email",
      eventKey: "order_confirmed",
      channel: "email",
      name: "Order Confirmed (Email)",
      subject: "DRIP 4 Order Confirmed — {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nYour order {{orderNumber}} is confirmed and being packed now. Estimated delivery: {{estimatedDays}}.\nView details: {{trackUrl}}\n\n— DRIP 4",
    },
    {
      id: "tpl_payment_rejected_email",
      eventKey: "payment_rejected",
      channel: "email",
      name: "Payment Not Matched (Email)",
      subject: "Action Needed: Payment Check for {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nWe could not match your payment for order {{orderNumber}}. Please check your TrxID or contact us{{supportPhoneSuffix}}.\n\n— DRIP 4",
    },
    {
      id: "tpl_order_delivered_email",
      eventKey: "order_delivered",
      channel: "email",
      name: "Order Delivered (Email)",
      subject: "Your DRIP 4 Order {{orderNumber}} Was Delivered",
      bodyTemplate:
        "Hi {{customerName}},\n\nYour order {{orderNumber}} has been delivered. Need a different size? Request an exchange within {{returnWindowDays}} days at {{trackUrl}}.\n\n— DRIP 4",
    },
    {
      id: "tpl_order_cancelled_email",
      eventKey: "order_cancelled",
      channel: "email",
      name: "Order Cancelled (Email)",
      subject: "DRIP 4 Order Cancelled — {{orderNumber}}",
      bodyTemplate:
        "Hi {{customerName}},\n\nOrder {{orderNumber}} has been cancelled. Questions? Reach us{{supportPhoneSuffix}}.\n\n— DRIP 4",
    },
    // Task 3.10 & Copy 6: Plain GSM-7 SMS templates (uses "Tk" instead of "৳" to keep 160-char single-segment limit)
    {
      id: "tpl_sms_order_placed",
      eventKey: "order_placed",
      channel: "sms",
      name: "SMS: Order Placed",
      subject: "Order Placed SMS",
      bodyTemplate:
        "DRIP 4: We got your order {{orderNumber}}. Total Tk {{totalBdt}}. We will call you to confirm. Details: {{trackUrl}}",
    },
    {
      id: "tpl_sms_order_confirmed",
      eventKey: "order_confirmed",
      channel: "sms",
      name: "SMS: Order Confirmed",
      subject: "Order Confirmed SMS",
      bodyTemplate:
        "DRIP 4: Order {{orderNumber}} is confirmed. We are packing it now. Delivery: {{estimatedDays}}. Track: {{trackUrl}}",
    },
    {
      id: "tpl_sms_payment_confirmed",
      eventKey: "payment_confirmed",
      channel: "sms",
      name: "SMS: Payment Approved",
      subject: "Payment Approved SMS",
      bodyTemplate:
        "DRIP 4: We received your payment of Tk {{totalBdt}} for order {{orderNumber}}. Thank you. Track: {{trackUrl}}",
    },
    {
      id: "tpl_sms_payment_rejected",
      eventKey: "payment_rejected",
      channel: "sms",
      name: "SMS: Payment Rejected",
      subject: "Payment Rejected SMS",
      bodyTemplate:
        "DRIP 4: We could not match your payment for order {{orderNumber}}. Please check your TrxID{{supportPhoneSuffix}}.",
    },
    {
      id: "tpl_sms_order_shipped",
      eventKey: "order_shipped",
      channel: "sms",
      name: "SMS: Order Shipped",
      subject: "Order Shipped SMS",
      bodyTemplate:
        "DRIP 4: Order {{orderNumber}} is on its way with {{courierName}}. Tracking: {{trackingNumber}}.{{codInstruction}} {{trackUrl}}",
    },
    {
      id: "tpl_sms_order_delivered",
      eventKey: "order_delivered",
      channel: "sms",
      name: "SMS: Order Delivered",
      subject: "Order Delivered SMS",
      bodyTemplate:
        "DRIP 4: Order {{orderNumber}} was delivered. Wrong size? Ask for an exchange within {{returnWindowDays}} days: {{trackUrl}}",
    },
    {
      id: "tpl_sms_order_cancelled",
      eventKey: "order_cancelled",
      channel: "sms",
      name: "SMS: Order Cancelled",
      subject: "Order Cancelled SMS",
      bodyTemplate:
        "DRIP 4: Order {{orderNumber}} was cancelled. Questions? Reach us{{supportPhoneSuffix}}.",
    },
    {
      id: "tpl_sms_order_refunded",
      eventKey: "order_refunded",
      channel: "sms",
      name: "SMS: Order Refunded",
      subject: "Order Refunded SMS",
      bodyTemplate:
        "DRIP 4: We sent your refund of Tk {{refundBdt}} for order {{orderNumber}}. It can take up to {{refundDays}} days to arrive.",
    },
    {
      id: "tpl_password_reset",
      eventKey: "password_reset",
      channel: "email",
      name: "Password Reset",
      subject: "Reset Your DRIP 4 Password",
      bodyTemplate:
        "Hi {{customerName}},\n\nUse this secure one-time reset link (valid for 30 minutes):\n{{resetUrl}}\n\nIf you did not request this, you can safely ignore this message.",
    },
  ];

  for (const tpl of defaultTemplates) {
    const existing = db
      .select()
      .from(schema.notificationTemplates)
      .where(
        and(
          eq(schema.notificationTemplates.eventKey, tpl.eventKey),
          eq(schema.notificationTemplates.channel, tpl.channel),
        ),
      )
      .get();
    if (!existing) {
      db.insert(schema.notificationTemplates)
        .values({ ...tpl, isEnabled: true, updatedAt: now })
        .run();
    }
  }

  // 10. Seed Feature Flags (Phase 2 & Phase 3 runtime toggles)
  const defaultFlags = [
    {
      key: "coupons_enabled",
      name: "Coupons & Promotions",
      description: "Allow customers to preview and apply promo codes at checkout.",
      enabled: true,
      category: "promotions",
    },
    {
      key: "reviews_enabled",
      name: "Product Reviews & Ratings",
      description: "Display moderated customer reviews and verified-purchase badges on product pages.",
      enabled: true,
      category: "storefront",
    },
    {
      key: "wishlist_enabled",
      name: "Customer Wishlists",
      description: "Allow signed-in shoppers to save favorite garments to their account wishlist.",
      enabled: true,
      category: "storefront",
    },
    {
      key: "returns_enabled",
      name: "Self-Service Returns & Exchanges",
      description: "Allow customers to submit return or size-exchange requests from their account.",
      enabled: true,
      category: "operations",
    },
    {
      key: "checkout_reservations_enabled",
      name: "Checkout Stock Reservations",
      description: "Temporarily hold variant stock during active checkout sessions with automatic TTL release.",
      enabled: true,
      category: "inventory",
    },
    {
      key: "gift_cards_enabled",
      name: "Gift Cards & Store Credit",
      description: "Enable admin-issued gift cards and store-credit redemption at checkout.",
      enabled: true,
      category: "extensions",
    },
    {
      key: "loyalty_points_enabled",
      name: "Loyalty Points & Rewards",
      description: "Award loyalty points on orders and let signed-in buyers redeem points at checkout.",
      enabled: true,
      category: "extensions",
    },
    {
      key: "public_api_v1_enabled",
      name: "Versioned Partner REST API (/api/v1)",
      description: "Enable scoped Bearer API key access for external ERP/POS/sync integrations.",
      enabled: true,
      category: "integrations",
    },
    {
      key: "outbound_webhooks_enabled",
      name: "Signed Outbound Webhooks",
      description: "Emit HMAC-SHA256 signed webhook events with retry logs on store lifecycle events.",
      enabled: true,
      category: "integrations",
    },
    {
      key: "courier_dispatch_enabled",
      name: "Bangladesh Courier Adapters",
      description: "Enable Steadfast, Pathao, and RedX courier dispatch adapters in Admin Orders.",
      enabled: true,
      category: "integrations",
    },
  ];

  for (const flag of defaultFlags) {
    const existing = db
      .select()
      .from(schema.featureFlags)
      .where(eq(schema.featureFlags.key, flag.key))
      .get();
    if (!existing) {
      db.insert(schema.featureFlags)
        .values({ ...flag, updatedAt: now })
        .run();
    }
  }

  return { ownerEmail };
}

if (require.main === module) {
  const res = seedDatabase();
  console.log(
    `DRIP 4 database seeded cleanly. Owner account: ${res.ownerEmail ?? "(none — run npm run admin:create)"}`,
  );
}
