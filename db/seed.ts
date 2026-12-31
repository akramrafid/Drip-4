import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, getSqlite } from "./index";
import * as schema from "./schema";
import { DRIP4_CATALOG, STORE_CATEGORIES } from "@/lib/catalog";
import { FORBIDDEN_DEFAULT_PASSWORD } from "@/lib/domain/auth";
import { hashPassword } from "@/lib/domain/password";

function nowIso() {
  return new Date().toISOString();
}

interface SeedOptions {
  ownerEmail?: string;
  ownerPassword?: string;
  mustChangePassword?: boolean;
}

/**
 * Adds everything that is missing, all or nothing. "next build" starts several workers on one new database:
 * the first one fills it while the others wait, so nobody builds pages from half a shop.
 */
export function seedDatabase(options?: SeedOptions) {
  return getSqlite()
    .transaction(() => addMissingRows(options))
    .immediate();
}

function addMissingRows(options?: SeedOptions) {
  const db = getDb();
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
        "Streetwear hoodies from Sylhet, made to be noticed. Pick the heavyweight chocolate fleece hoodie with a 4 stitched on the back, or the black Bredrin hoodie with red shoulder panels and a front pocket. Sizes S to XL. Order today and pay cash on delivery.",
      body:
        "Every DRIP 4 hoodie is cut for an easy, structured streetwear drape. Choose the Chocolate Hoodie for heavyweight fleece, a rolled raw-edge hem, and tonal stitched back 4 detailing, or the Bredrin Black Hoodie for crisp red shoulder panels and a kangaroo pocket. All hoodies ship from Sylhet in sizes S to XL with cash on delivery across Bangladesh and size exchanges available after delivery.",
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
        "Chunky ribbed pullovers for cool Sylhet evenings. Each sweater has raglan sleeves, a round neck and a small red embroidery above the left cuff. Pick cobalt blue or butter yellow. Sizes S to XL, delivered across Bangladesh with cash on delivery.",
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
      name: "Studio Pickup (Sylhet)",
      areasJson: JSON.stringify(["Sylhet"]),
      methodType: "local_pickup",
      rateMinor: 0,
      freeShippingThresholdMinor: null,
      estimatedDays: "Ready within 24 hours",
      instructions: "Collect your order directly from DRIP 4 Studio in Sylhet once confirmation is sent.",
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
    contact_email: "",
    contact_phone: "",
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

  // 8. Seed Default CMS Pages (plain English per Layout 8 & Copy 1–5; editable in Admin -> CMS Pages)
  const defaultPages = [
    {
      id: "page_about",
      slug: "about",
      title: "About DRIP 4",
      excerpt: "Streetwear hoodies, full sleeves, and chunky knit sweaters from Sylhet.",
      contentMarkdown: `# About DRIP 4

DRIP 4 is a streetwear label based in Sylhet, Bangladesh. We focus on small drops with strong silhouettes, clean graphics, and pieces you can inspect from every angle before you order.

## What we make
- **Hoodies:** The heavyweight [Chocolate Hoodie · 4](/products/chocolate-hoodie) with a raw hem and stitched back 4, and the [Bredrin Black Hoodie](/products/bredrin-black-hoodie) with red shoulder panels.
- **Full Sleeves:** Boxy [Black](/products/black-full-sleeve) and [White](/products/white-full-sleeve) Adrenaline full sleeve tees with script down both arms.
- **Knitwear:** Chunky ribbed [Blue](/products/blue-pullover-sweater) and [Yellow](/products/yellow-pullover-sweater) pullover sweaters for cool Sylhet evenings.

## How we ship
Every order is checked and packed in Sylhet before handover to the courier. You can pay Cash on Delivery anywhere in Bangladesh, and exchange your size after delivery if the fit is not right.

Browse the full [shop](/shop) or read our [size guide](/size-guide) before you pick a piece.`,
      sortOrder: 1,
    },
    {
      id: "page_shipping_returns",
      slug: "shipping-returns",
      title: "Delivery, Exchange & Returns",
      excerpt: "Delivery fees and times across Bangladesh, plus how to exchange a size or request a return.",
      contentMarkdown: `# Delivery, Exchange & Returns

We deliver across all 64 districts in Bangladesh from Sylhet, with Cash on Delivery available nationwide.

## Delivery fees and times
| Area | Standard fee | Free delivery over | Usual delivery time |
| --- | --- | --- | --- |
| Inside Dhaka | ৳80 | ৳3,000 | 1–2 business days |
| Outside Dhaka | ৳150 | ৳4,000 | 3–5 business days |
| Sylhet Studio Pickup | Free | Always free | Ready after confirmation |

*Note: Exact fees and thresholds are always shown live at [checkout](/checkout) before you confirm your order.*

## How to exchange a size (step by step)
1. Open the private order link sent in your confirmation message (or sign in to your [Account](/account)).
2. Choose **Exchange**, pick the replacement size you want, and tell us briefly why.
3. Keep the piece unworn with its original hang-tag attached.
4. Once our team receives the piece back, we ship the replacement size right away.

## What can be returned or exchanged
- Requests can be made within **7 days** of delivery.
- Items must be unworn, unwashed, and have their hang-tags attached.
- Items that have been worn, washed, altered, or damaged after delivery cannot be returned.

## Refunds
- If you paid online or via bKash/Nagad and your return is approved (or a prepaid order cannot be delivered), we send the refund back to the same payment method or as store credit after we check the returned item.
- If you paid with a gift card, that amount goes straight back onto your gift card.`,
      sortOrder: 2,
    },
    {
      id: "page_faq",
      slug: "faq",
      title: "Questions & Answers",
      excerpt: "Quick answers about DRIP 4 sizes, cash on delivery, bKash and Nagad payment, delivery time, exchanges, and order tracking.",
      contentMarkdown: `# Questions & Answers

Direct answers to the most common questions about DRIP 4 pieces, delivery, payment, and exchanges.

## Sizing & care

### Which size should I take?
Every DRIP 4 piece comes in **S, M, L, and XL**. Our hoodies and full sleeves have a relaxed, boxy fit — pick your usual size for that drape, or size down if you prefer a closer fit. See our [Size Guide](/size-guide) to measure a garment you already wear.

### Is the photo the real colour?
Yes — we shoot our garments in studio lighting and show both hanger views and lookbook photos. Slight differences can appear depending on your phone screen brightness and colour profile.

### How do I wash printed hoodies and full sleeves?
Turn the garment inside out, wash cold on a gentle cycle, avoid bleach, and dry in the shade. Never iron directly over printed graphics or sleeve lettering.

## Delivery

### What does delivery cost and how long does it take?
Inside Dhaka delivery is **৳80** (usually 1–2 business days; free on orders over ৳3,000). Outside Dhaka delivery is **৳150** (usually 3–5 business days; free on orders over ৳4,000).

## Payment

### Can I pay Cash on Delivery?
Yes — Cash on Delivery is available across all 64 districts of Bangladesh. New COD orders are confirmed briefly by phone or SMS code before packing.

### How do I pay with bKash or Nagad?
When bKash or Nagad is enabled at checkout, send the exact order total to the number shown on screen, then enter your Transaction ID (TrxID) and the last 4 digits of the number you sent from. Our team checks it and notifies you once approved.

### What if I typed the wrong TrxID?
Do not place a second order. Reply to our confirmation call or message us from the [Contact](/pages/contact) page with your order number and the correct TrxID so we can check it right away.

## After the order

### How do I track, change, or cancel my order?
Use your private order link or visit [Track Order](/orders/track) with your order number and phone number. You can cancel your order in one tap directly from your order link any time before we start packing it.

### How do I exchange a size?
After delivery, open your private order link (or [Account](/account)) within **7 days** and submit a size exchange request.`,
      sortOrder: 3,
    },
    {
      id: "page_contact",
      slug: "contact",
      title: "Contact DRIP 4",
      excerpt: "Reach DRIP 4 in Sylhet for sizing help, order updates, delivery questions, or size exchanges.",
      contentMarkdown: `# Contact DRIP 4

Have a question about a size, an active order, or a payment check? Include your order number (for example \`D4-20261229-XXXXXX\`) if you are asking about an existing order so we can look it up quickly.

## Self-service links
- **Check order status:** [Track your order](/orders/track)
- **Sizing help:** [Read the Size Guide](/size-guide)
- **Delivery & exchange steps:** [Delivery, Exchange & Returns](/pages/shipping-returns)
- **Common questions:** [Questions & Answers](/pages/faq)

## Direct support
Our active phone, WhatsApp, email, and support hours are shown in the footer whenever our desk is open. You can also manage exchanges and cancellations directly from your private order confirmation link.`,
      sortOrder: 4,
    },
    {
      id: "page_privacy",
      slug: "privacy-policy",
      title: "Privacy Policy",
      excerpt: "How DRIP 4 collects, uses, and protects your order, delivery, and contact details.",
      contentMarkdown: `# Privacy Policy

We only collect the details we need to confirm, pack, deliver, and support your DRIP 4 orders.

## What information we collect
- **Order details:** Your name, Bangladesh mobile number, delivery address, optional email, and the items you ordered.
- **Payment references:** For bKash/Nagad or online payments, we keep only the transaction reference and payment status. We never see or store card numbers or mobile banking PINs.
- **Account details (optional):** If you create an account, we keep your saved addresses, order history, wishlist, and loyalty points.

## How we use your information
- To confirm Cash on Delivery orders and send order updates by SMS or email.
- To hand your delivery name, phone, and address to our delivery courier so the rider can reach you.
- To process size exchanges, returns, and refunds.

## Your choices
- You can shop as a guest without creating an account.
- If you create an account, you can download a copy of your saved data anytime from the [Account](/account) page.
- We do not sell your phone number or email address to third parties.

*Draft policy for DRIP 4. The store owner should review and approve final legal wording before launch.*`,
      sortOrder: 5,
    },
    {
      id: "page_terms",
      slug: "terms",
      title: "Terms & Conditions",
      excerpt: "Plain-language terms for ordering, prices in BDT, delivery, cash on delivery, and exchanges at DRIP 4.",
      contentMarkdown: `# Terms & Conditions

By placing an order on DRIP 4, you agree to these plain-language store terms.

## Prices & availability
- All prices are shown in Bangladeshi Taka (BDT / ৳).
- The final total — including delivery fee and any discount — is always calculated and shown clearly before you tap **Place Order**.
- Stock is checked when you place your order. If an item sells out before we pack it, we will contact you promptly and refund any prepaid amount.

## Order confirmation & delivery
- Cash on Delivery orders may require a brief phone call or SMS confirmation before packing.
- Delivery times are estimates and may shift during public holidays, heavy rain, or courier disruptions.

## Cancellations, exchanges & returns
- You can cancel an order before packing begins from your private order link or [Account](/account).
- Eligible size exchanges and returns follow our [Delivery, Exchange & Returns](/pages/shipping-returns) policy.

*Draft terms for DRIP 4. The store owner should review and approve final legal wording before launch.*`,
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

  // 11. Seed Copy 8 Starter Blog Posts (idempotent by slug; post #8 kept as draft pending studio photos)
  const defaultPosts: {
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    contentMarkdown: string;
    coverImage: string;
    coverAlt: string;
    categorySlug: string;
    relatedProductSlugs: string[];
    status: "draft" | "published";
  }[] = [
    {
      id: "post_hoodie_size_tape",
      slug: "how-to-find-your-hoodie-size-with-a-tape-measure",
      title: "How to find your hoodie size with a tape measure",
      excerpt:
        "Measure a hoodie you already love flat on a bed in under two minutes so you pick S, M, L, or XL with confidence.",
      coverImage: "/lookbook/chocolate-hoodie-back.jpeg",
      coverAlt: "Chocolate Hoodie back showing relaxed boxy drape",
      categorySlug: "hoodies",
      relatedProductSlugs: ["chocolate-hoodie", "bredrin-black-hoodie"],
      status: "published",
      contentMarkdown: `Measuring a hoodie you already own is the fastest way to avoid ordering the wrong size online.

## What you need
1. A soft tape measure (or a ruler and a piece of string).
2. One hoodie from your wardrobe whose fit you like.
3. A flat surface like a bed or table.

## Three measurements that matter
| Measurement | Where to measure | Why it matters |
| --- | --- | --- |
| Chest width | Straight across from armpit to armpit | Controls how relaxed or close the torso feels |
| Body length | Top of shoulder beside collar down to hem | Decides whether the hoodie hits your hip or sits cropped |
| Sleeve length | Shoulder seam to the end of the cuff | Matters most if you have longer arms |

## Choosing between boxy and closer fits
Both the [Chocolate Hoodie · 4](/products/chocolate-hoodie) and the [Bredrin Black Hoodie](/products/bredrin-black-hoodie) come in sizes **S, M, L, and XL**. Take your usual size for an easy streetwear drape, or go down one size if you want less room across the shoulders.

Still unsure? Check our [Size Guide](/size-guide) or browse all [Hoodies](/shop/hoodies).`,
    },
    {
      id: "post_oversized_boxy_regular",
      slug: "oversized-boxy-or-regular-which-fit-is-for-you",
      title: "Oversized, boxy or regular: which fit is for you?",
      excerpt:
        "Understand the real difference between boxy, oversized, and regular streetwear cuts before picking your next tee or hoodie.",
      coverImage: "/lookbook/black-full-sleeve-front.jpeg",
      coverAlt: "Boxy Black Full Sleeve Adrenaline tee worn in studio",
      categorySlug: "full-sleeves",
      relatedProductSlugs: ["black-full-sleeve", "white-full-sleeve"],
      status: "published",
      contentMarkdown: `A boxy tee and an oversized tee do not hang the same way, even when both feel roomy across the chest.

## How the three fits compare
| Fit style | Width | Length | Best look |
| --- | --- | --- | --- |
| Regular | Close to body | Standard hip length | Neat, everyday layering |
| Boxy | Wide chest & dropped shoulders | Slightly cleaner waist length | Structured silhouette without looking baggy |
| Oversized | Wide chest & sleeves | Longer hem | Loose, relaxed street layering |

## Why we cut our Adrenaline full sleeves boxy
A boxy cut lets graphics down both sleeves sit flat and readable without excess fabric bunching at your waist. Both the [Black Full Sleeve · Adrenaline](/products/black-full-sleeve) and [White Full Sleeve · Adrenaline](/products/white-full-sleeve) use this silhouette.

Explore all [Full Sleeves](/shop/full-sleeves) or compare sizing on the [Size Guide](/size-guide).`,
    },
    {
      id: "post_gsm_dhaka_winter",
      slug: "what-gsm-means-for-a-bangladesh-winter",
      title: "What GSM means, and which weight suits a Sylhet & Bangladesh winter",
      excerpt:
        "A plain-English guide to fabric weight (GSM) so you do not overheat in mild November evenings or freeze in January.",
      coverImage: "/lookbook/chocolate-hoodie-front-light.jpeg",
      coverAlt: "Close-up of heavyweight chocolate fleece cuff and hem",
      categorySlug: "hoodies",
      relatedProductSlugs: ["chocolate-hoodie", "blue-pullover-sweater"],
      status: "published",
      contentMarkdown: `**GSM** stands for grams per square metre — it simply tells you how dense and heavy a knitted fabric is.

## Quick GSM guide for Bangladesh weather
| GSM range | Feel | Best time of year in Sylhet & BD |
| --- | --- | --- |
| 180–220 GSM | Breathable, structured tee | Year-round evenings and AC rooms |
| 240–280 GSM | Mid-weight fleece or knit | November and February |
| 320+ GSM | Heavyweight fleece | Cool December and January nights |

## Picking your winter layer
- For breezy late-autumn evenings, start with a boxy full sleeve or a breathable chunky knit like the [Blue Pullover Sweater](/products/blue-pullover-sweater).
- For cold January nights on a bike or rooftop, reach for structured heavyweight fleece like the [Chocolate Hoodie · 4](/products/chocolate-hoodie).

Browse our [Hoodies](/shop/hoodies) and [Knitwear](/shop/knitwear) collections.`,
    },
    {
      id: "post_wash_printed_hoodie",
      slug: "how-to-wash-a-printed-hoodie-so-the-print-lasts",
      title: "How to wash a printed hoodie so the print lasts",
      excerpt:
        "Five simple wash habits that keep screen prints sharp, stop fleece from pilling, and prevent shrinkage.",
      coverImage: "/lookbook/bredrin-hoodie-front.jpeg",
      coverAlt: "Bredrin Black Hoodie with chest print and red panels",
      categorySlug: "hoodies",
      relatedProductSlugs: ["bredrin-black-hoodie", "black-full-sleeve"],
      status: "published",
      contentMarkdown: `Most cracked prints and faded dark hoodies happen in the wash, not while wearing them.

## 5 habits that protect prints and fleece
1. **Turn the piece inside out** before washing so the graphic does not rub against zippers or the drum.
2. **Wash cold** with mild liquid detergent — hot water loosens ink and shrinks cotton blends.
3. **Skip bleach and harsh stain removers** on dark colours like black and chocolate.
4. **Dry in the shade** on a flat surface or broad hanger instead of harsh midday sun.
5. **Never iron directly on the print.** If needed, steam lightly from the inside.

These steps apply to printed pieces like the [Bredrin Black Hoodie](/products/bredrin-black-hoodie) and both [Adrenaline Full Sleeves](/products/black-full-sleeve). Browse all [Hoodies](/shop/hoodies).`,
    },
    {
      id: "post_full_sleeve_or_hoodie",
      slug: "full-sleeve-or-hoodie-what-to-wear-november-to-february",
      title: "Full sleeve or hoodie: what to wear from November to February",
      excerpt:
        "Sylhet weather shifts fast between afternoon sun and night breeze. Here is how to pick between a full sleeve, sweater, and hoodie.",
      coverImage: "/lookbook/white-full-sleeve-front.jpeg",
      coverAlt: "Off-White Full Sleeve Adrenaline tee worn casually",
      categorySlug: "full-sleeves",
      relatedProductSlugs: ["white-full-sleeve", "yellow-pullover-sweater"],
      status: "published",
      contentMarkdown: `In Bangladesh, midday in December can still feel warm while evening rides drop several degrees in an hour.

## Month-by-month layering
- **November:** A boxy full sleeve like the [White Full Sleeve · Adrenaline](/products/white-full-sleeve) keeps you comfortable in daytime sun and cool after sunset.
- **December:** Pair a knit layer such as the [Yellow Pullover Sweater](/products/yellow-pullover-sweater) over a light tee.
- **January:** Go straight for heavyweight fleece hoodies for early mornings and late nights.
- **February:** Switch back to full sleeves as afternoon temperatures climb.

See all [Full Sleeves](/shop/full-sleeves) or explore the full [DRIP 4 collection](/shop).`,
    },
    {
      id: "post_style_chocolate_hoodie",
      slug: "5-ways-to-style-a-chocolate-brown-hoodie",
      title: "5 ways to style a chocolate brown hoodie",
      excerpt:
        "Chocolate brown pairs cleanly with black, off-white, washed denim, and earthy neutrals. Here are five easy outfits.",
      coverImage: "/lookbook/chocolate-hoodie-front-dark.jpeg",
      coverAlt: "Chocolate Hoodie styled under studio lighting",
      categorySlug: "hoodies",
      relatedProductSlugs: ["chocolate-hoodie", "white-full-sleeve"],
      status: "published",
      contentMarkdown: `A rich chocolate brown hoodie works as a neutral just like black, while feeling warmer and more distinctive.

## Five effortless combinations
1. **Cream & off-white contrast:** Layer the [White Full Sleeve · Adrenaline](/products/white-full-sleeve) underneath so a clean off-white hem peeks below the raw edge of the [Chocolate Hoodie · 4](/products/chocolate-hoodie).
2. **All-black base:** Pair with relaxed black cargos or wide-leg denim and monochrome sneakers.
3. **Washed blue denim:** Mid-wash or vintage faded jeans brighten the deep chocolate fleece.
4. **Stone or khaki trousers:** Warm beige tones create a tonal streetwear palette without effort.
5. **Under a dark overshirt or jacket:** Let the structured hood sit cleanly over a charcoal collar on cold nights.

Shop the [Chocolate Hoodie · 4](/products/chocolate-hoodie) or see all [Hoodies](/shop/hoodies).`,
    },
    {
      id: "post_how_cod_works",
      slug: "how-cash-on-delivery-works-at-drip-4",
      title: "How cash on delivery works at DRIP 4",
      excerpt:
        "From tapping Place Order to handing cash to the rider — everything to expect when ordering Cash on Delivery in Bangladesh.",
      coverImage: "/lookbook/knit-sweaters-duo.jpeg",
      coverAlt: "DRIP 4 cobalt blue and butter yellow knit pullover sweaters",
      categorySlug: "knitwear",
      relatedProductSlugs: ["blue-pullover-sweater", "yellow-pullover-sweater"],
      status: "published",
      contentMarkdown: `Most shoppers in Bangladesh prefer paying in cash when the parcel reaches their door — so we built our checkout around making Cash on Delivery clear and fast.

## Step by step
1. **Pick your piece and size** — try the [Blue Pullover Sweater](/products/blue-pullover-sweater) or [Yellow Pullover Sweater](/products/yellow-pullover-sweater) in S, M, L, or XL.
2. **Enter your name, mobile number, and district/area** at [checkout](/checkout). No email or account is needed for COD.
3. **See your exact delivery fee upfront** — Inside Dhaka is ৳80 (free over ৳3,000) and Outside Dhaka is ৳150 (free over ৳4,000).
4. **Confirm your order:** Our team gives a quick confirmation call (or you can confirm via SMS code on your private order page) before packing.
5. **Pay the rider on delivery:** Keep the exact cash total ready when the courier arrives.

Need to check an active parcel? Visit [Track Order](/orders/track) or browse [Knitwear](/shop/knitwear).`,
    },
    {
      id: "post_how_we_make_a_drop",
      slug: "how-we-make-a-drop-from-sketch-to-parcel",
      title: "How we make a drop, from sketch to parcel",
      excerpt: "Behind the scenes of a DRIP 4 drop — draft awaiting real studio and workshop photos from the owner.",
      coverImage: "/lookbook/chocolate-hoodie-back.jpeg",
      coverAlt: "DRIP 4 studio sample preview",
      categorySlug: "hoodies",
      relatedProductSlugs: ["chocolate-hoodie", "bredrin-black-hoodie"],
      status: "draft",
      contentMarkdown: `*Draft held pending real behind-the-scenes photos and confirmed production notes from the DRIP 4 team.*

## 1. Concept & silhouette
Add real sketch photos and fit notes before publishing.

## 2. Fabric & sample testing
Add real fabric swatch and wash-test photos before publishing.

## 3. Packing & quality check
Add real packing desk photos before publishing.`,
    },
  ];

  for (const post of defaultPosts) {
    const existing = db
      .select({ id: schema.posts.id })
      .from(schema.posts)
      .where(eq(schema.posts.slug, post.slug))
      .get();
    if (!existing) {
      db.insert(schema.posts)
        .values({
          id: post.id,
          slug: post.slug,
          title: post.title,
          excerpt: post.excerpt,
          contentMarkdown: post.contentMarkdown,
          coverImage: post.coverImage,
          coverAlt: post.coverAlt,
          authorName: "DRIP 4 Studio",
          categorySlug: post.categorySlug,
          relatedProductSlugsJson: JSON.stringify(post.relatedProductSlugs),
          status: post.status,
          seoTitle: `${post.title} | DRIP 4`,
          seoDescription: post.excerpt,
          publishedAt: post.status === "published" ? now : null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
  }

  return { ownerEmail };
}

const isDirectSeedCli =
  typeof require !== "undefined" && typeof module !== "undefined"
    ? require.main === module
    : typeof process !== "undefined" &&
      typeof process.argv?.[1] === "string" &&
      /db[\\/]seed\.ts$/.test(process.argv[1]);

if (isDirectSeedCli) {
  const res = seedDatabase();
  console.log(
    `DRIP 4 database seeded cleanly. Owner account: ${res.ownerEmail ?? "(none — run npm run admin:create)"}`,
  );
}
