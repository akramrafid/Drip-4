import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

export const USER_ROLES = [
  "owner",
  "admin",
  "store_manager",
  "order_manager",
  "inventory_staff",
  "customer",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = [
  "pending_payment",
  "processing",
  "on_hold",
  "completed",
  "cancelled",
  "failed",
  "refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "unpaid",
  "pending_verification",
  "paid",
  "partially_refunded",
  "refunded",
  "failed",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const FULFILLMENT_STATUSES = [
  "unfulfilled",
  "packing",
  "shipped",
  "delivered",
  "returned",
  "cancelled",
] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export const PRODUCT_STATUSES = ["draft", "published", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const RETURN_STATUSES = [
  "requested",
  "approved",
  "received",
  "refunded",
  "exchanged",
  "rejected",
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    role: text("role").$type<UserRole>().notNull().default("customer"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    totpSecret: text("totp_secret"),
    totpEnabled: integer("totp_enabled", { mode: "boolean" }).notNull().default(false),
    mustChangePassword: integer("must_change_password", { mode: "boolean" })
      .notNull()
      .default(false),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: text("locked_until"),
    newsletterOptIn: integer("newsletter_opt_in", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

export const addresses = sqliteTable(
  "addresses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Home"),
    recipientName: text("recipient_name").notNull(),
    phone: text("phone").notNull(),
    division: text("division").notNull().default("Dhaka"),
    district: text("district").notNull().default("Dhaka"),
    area: text("area").notNull(),
    streetAddress: text("street_address").notNull(),
    postalCode: text("postal_code"),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("addresses_user_id_idx").on(table.userId)],
);

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    intro: text("intro"),
    body: text("body"),
    faqJson: text("faq_json"),
    imageUrl: text("image_url"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    sortOrder: integer("sort_order").notNull().default(0),
    isVisible: integer("is_visible", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("categories_slug_unique").on(table.slug)],
);

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    shortDescription: text("short_description"),
    description: text("description"),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    garmentKind: text("garment_kind").notNull().default("tee"),
    colorHex: text("color_hex").notNull().default("#141415"),
    status: text("status").$type<ProductStatus>().notNull().default("published"),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    showOnRail: integer("show_on_rail", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    // Integer minor units (paisa = BDT * 100)
    basePriceMinor: integer("base_price_minor").notNull(),
    salePriceMinor: integer("sale_price_minor"),
    saleStartsAt: text("sale_starts_at"),
    saleEndsAt: text("sale_ends_at"),
    detailsJson: text("details_json").notNull().default("[]"),
    frontImage: text("front_image"),
    backImage: text("back_image"),
    sideImage: text("side_image"),
    fabric: text("fabric"),
    gsm: integer("gsm"),
    care: text("care"),
    fitNote: text("fit_note"),
    madeIn: text("made_in"),
    modelNote: text("model_note"),
    faqJson: text("faq_json"),
    styleGroup: text("style_group"),
    sizeChartId: text("size_chart_id"),
    videoUrl: text("video_url"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("products_slug_unique").on(table.slug),
    index("products_category_status_idx").on(table.categoryId, table.status),
  ],
);

export const productMedia = sqliteTable(
  "product_media",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: text("alt").notNull(),
    label: text("label"),
    kind: text("kind").notNull().default("lookbook"),
    width: integer("width"),
    height: integer("height"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("product_media_product_id_idx").on(table.productId)],
);

export const productVariants = sqliteTable(
  "product_variants",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    size: text("size").notNull(),
    color: text("color").notNull().default("Default"),
    priceMinor: integer("price_minor"),
    stockQuantity: integer("stock_quantity").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    allowBackorder: integer("allow_backorder", { mode: "boolean" }).notNull().default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("product_variants_sku_unique").on(table.sku),
    uniqueIndex("product_variants_product_size_color_unique").on(
      table.productId,
      table.size,
      table.color,
    ),
    index("product_variants_product_id_idx").on(table.productId),
  ],
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: text("id").primaryKey(),
    variantId: text("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: text("reason").notNull(),
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    note: text("note"),
    actorUserId: text("actor_user_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("stock_movements_variant_id_idx").on(table.variantId)],
);

export const carts = sqliteTable(
  "carts",
  {
    id: text("id").primaryKey(),
    guestToken: text("guest_token"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    couponCode: text("coupon_code"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("carts_guest_token_unique").on(table.guestToken),
    index("carts_user_id_idx").on(table.userId),
  ],
);

export const cartItems = sqliteTable(
  "cart_items",
  {
    id: text("id").primaryKey(),
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: text("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("cart_items_cart_variant_unique").on(table.cartId, table.variantId),
  ],
);

export const shippingZones = sqliteTable(
  "shipping_zones",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    areasJson: text("areas_json").notNull().default("[]"),
    methodType: text("method_type").notNull().default("flat_rate"),
    rateMinor: integer("rate_minor").notNull().default(0),
    freeShippingThresholdMinor: integer("free_shipping_threshold_minor"),
    estimatedDays: text("estimated_days").notNull().default("2-4 business days"),
    instructions: text("instructions"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("shipping_zones_code_unique").on(table.code)],
);

export const taxSettings = sqliteTable("tax_settings", {
  id: text("id").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  mode: text("mode").$type<"inclusive" | "exclusive">().notNull().default("inclusive"),
  // Basis points: 500 = 5.00%, 750 = 7.50%, 1500 = 15.00%
  rateBps: integer("rate_bps").notNull().default(0),
  applyToShipping: integer("apply_to_shipping", { mode: "boolean" }).notNull().default(false),
  label: text("label").notNull().default("VAT"),
  updatedAt: text("updated_at").notNull(),
});

export const paymentMethods = sqliteTable(
  "payment_methods",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    instructions: text("instructions"),
    accountDetails: text("account_details"),
    accountType: text("account_type"),
    requiresReference: integer("requires_reference", { mode: "boolean" })
      .notNull()
      .default(false),
    isEnabled: integer("is_enabled", { mode: "boolean" }).notNull().default(true),
    sandboxMode: integer("sandbox_mode", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("payment_methods_code_unique").on(table.code)],
);

export const coupons = sqliteTable(
  "coupons",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    description: text("description"),
    type: text("type").$type<"percentage" | "fixed_cart" | "free_shipping">().notNull(),
    value: integer("value").notNull(),
    minOrderMinor: integer("min_order_minor").notNull().default(0),
    maxDiscountMinor: integer("max_discount_minor"),
    usageLimit: integer("usage_limit"),
    perCustomerLimit: integer("per_customer_limit"),
    firstPurchaseOnly: integer("first_purchase_only", { mode: "boolean" }).notNull().default(false),
    applicableCategoryIdsJson: text("applicable_category_ids_json").notNull().default("[]"),
    applicableProductIdsJson: text("applicable_product_ids_json").notNull().default("[]"),
    usageCount: integer("usage_count").notNull().default(0),
    startsAt: text("starts_at"),
    expiresAt: text("expires_at"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("coupons_code_unique").on(table.code)],
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    orderNumber: text("order_number").notNull(),
    idempotencyKey: text("idempotency_key"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    customerEmail: text("customer_email").notNull(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("pending_payment"),
    paymentStatus: text("payment_status").$type<PaymentStatus>().notNull().default("unpaid"),
    fulfillmentStatus: text("fulfillment_status")
      .$type<FulfillmentStatus>()
      .notNull()
      .default("unfulfilled"),
    paymentMethodCode: text("payment_method_code").notNull(),
    paymentMethodName: text("payment_method_name").notNull(),
    paymentReference: text("payment_reference"),
    paymentSenderLast4: text("payment_sender_last4"),
    accessKeyHash: text("access_key_hash"),
    codConfirmedAt: text("cod_confirmed_at"),
    codConfirmedBy: text("cod_confirmed_by"),
    codOtpHash: text("cod_otp_hash"),
    codOtpExpiresAt: text("cod_otp_expires_at"),
    needsRefundReview: integer("needs_refund_review", { mode: "boolean" })
      .notNull()
      .default(false),
    shippingZoneId: text("shipping_zone_id"),
    shippingMethodName: text("shipping_method_name").notNull(),
    shippingAddressJson: text("shipping_address_json").notNull(),
    currency: text("currency").notNull().default("BDT"),
    subtotalMinor: integer("subtotal_minor").notNull(),
    discountMinor: integer("discount_minor").notNull().default(0),
    shippingMinor: integer("shipping_minor").notNull().default(0),
    taxMinor: integer("tax_minor").notNull().default(0),
    giftCardCode: text("gift_card_code"),
    giftCardMinor: integer("gift_card_minor").notNull().default(0),
    giftCardRefundedMinor: integer("gift_card_refunded_minor").notNull().default(0),
    loyaltyPointsRedeemed: integer("loyalty_points_redeemed").notNull().default(0),
    loyaltyDiscountMinor: integer("loyalty_discount_minor").notNull().default(0),
    loyaltyPointsPending: integer("loyalty_points_pending").notNull().default(0),
    loyaltyPointsAwardedAt: text("loyalty_points_awarded_at"),
    benefitsReversedAt: text("benefits_reversed_at"),
    deliveredAt: text("delivered_at"),
    exchangeOfOrderId: text("exchange_of_order_id"),
    refundedMinor: integer("refunded_minor").notNull().default(0),
    totalMinor: integer("total_minor").notNull(),
    couponCode: text("coupon_code"),
    customerNote: text("customer_note"),
    termsAcceptedAt: text("terms_accepted_at"),
    restockedAt: text("restocked_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("orders_order_number_unique").on(table.orderNumber),
    uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey),
    uniqueIndex("orders_payment_ref_unique").on(table.paymentMethodCode, table.paymentReference),
    index("orders_user_id_idx").on(table.userId),
    index("orders_status_idx").on(table.status),
    // The admin list, newest first: all orders, and one index for each filter.
    index("orders_created_idx").on(table.createdAt, table.id),
    index("orders_status_created_idx").on(table.status, table.createdAt, table.id),
    index("orders_payment_status_created_idx").on(table.paymentStatus, table.createdAt, table.id),
    index("orders_refund_review_created_idx").on(
      table.needsRefundReview,
      table.createdAt,
      table.id,
    ),
  ],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: text("product_id"),
    variantId: text("variant_id"),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    skuSnapshot: text("sku_snapshot").notNull(),
    sizeSnapshot: text("size_snapshot").notNull(),
    colorSnapshot: text("color_snapshot").notNull().default("Default"),
    imageSnapshot: text("image_snapshot"),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    quantity: integer("quantity").notNull(),
    lineTotalMinor: integer("line_total_minor").notNull(),
  },
  (table) => [index("order_items_order_id_idx").on(table.orderId)],
);

export const orderEvents = sqliteTable(
  "order_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    visibleToCustomer: integer("visible_to_customer", { mode: "boolean" })
      .notNull()
      .default(false),
    actorUserId: text("actor_user_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("order_events_order_id_idx").on(table.orderId)],
);

export const paymentAttempts = sqliteTable(
  "payment_attempts",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id"),
    idempotencyKey: text("idempotency_key"),
    amountMinor: integer("amount_minor").notNull(),
    status: text("status").notNull().default("initiated"),
    redactedPayloadJson: text("redacted_payload_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("payment_attempts_provider_event_unique").on(
      table.provider,
      table.providerEventId,
    ),
    index("payment_attempts_order_id_idx").on(table.orderId),
  ],
);

export const shipments = sqliteTable(
  "shipments",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    courierName: text("courier_name").notNull(),
    trackingNumber: text("tracking_number").notNull(),
    trackingUrl: text("tracking_url"),
    status: text("status").notNull().default("dispatched"),
    needsChecking: integer("needs_checking", { mode: "boolean" }).notNull().default(false),
    dispatchedAt: text("dispatched_at"),
    deliveredAt: text("delivered_at"),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("shipments_order_id_idx").on(table.orderId)],
);

export const storeSettings = sqliteTable("store_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id"),
    actorEmail: text("actor_email"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    metadataJson: text("metadata_json"),
    ipAddress: text("ip_address"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("audit_logs_created_at_idx").on(table.createdAt)],
);

// --- Phase 2 (P1) & Phase 3 (P2) Commerce Tables ---

export const couponRedemptions = sqliteTable(
  "coupon_redemptions",
  {
    id: text("id").primaryKey(),
    couponId: text("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    customerEmail: text("customer_email").notNull(),
    discountMinor: integer("discount_minor").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("coupon_redemptions_coupon_idx").on(table.couponId),
    index("coupon_redemptions_email_idx").on(table.customerEmail),
  ],
);

export const stockReservations = sqliteTable(
  "stock_reservations",
  {
    id: text("id").primaryKey(),
    variantId: text("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    sessionKey: text("session_key").notNull(),
    quantity: integer("quantity").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("stock_reservations_variant_session_unique").on(
      table.variantId,
      table.sessionKey,
    ),
    index("stock_reservations_expires_idx").on(table.expiresAt),
  ],
);

export const refunds = sqliteTable(
  "refunds",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    amountMinor: integer("amount_minor").notNull(),
    cashAmountMinor: integer("cash_amount_minor").notNull().default(0),
    giftCardAmountMinor: integer("gift_card_amount_minor").notNull().default(0),
    giftCardCode: text("gift_card_code"),
    reason: text("reason").notNull(),
    provider: text("provider").notNull(),
    providerRefundId: text("provider_refund_id"),
    status: text("status").notNull().default("completed"),
    restocked: integer("restocked", { mode: "boolean" }).notNull().default(false),
    actorUserId: text("actor_user_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("refunds_order_id_idx").on(table.orderId)],
);

export const returnRequests = sqliteTable(
  "return_requests",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    customerEmail: text("customer_email").notNull(),
    type: text("type").$type<"return" | "exchange">().notNull().default("return"),
    status: text("status").$type<ReturnStatus>().notNull().default("requested"),
    reason: text("reason").notNull(),
    itemsJson: text("items_json").notNull().default("[]"),
    resolutionNote: text("resolution_note"),
    refundAmountMinor: integer("refund_amount_minor").notNull().default(0),
    restockedAt: text("restocked_at"),
    exchangeOrderId: text("exchange_order_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("return_requests_order_id_idx").on(table.orderId)],
);

export const reviews = sqliteTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    authorEmail: text("author_email").notNull(),
    rating: integer("rating").notNull(),
    title: text("title"),
    body: text("body").notNull(),
    verifiedPurchase: integer("verified_purchase", { mode: "boolean" }).notNull().default(false),
    status: text("status").$type<ReviewStatus>().notNull().default("pending"),
    adminReply: text("admin_reply"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("reviews_product_status_idx").on(table.productId, table.status),
  ],
);

export const wishlists = sqliteTable(
  "wishlists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("wishlists_user_product_unique").on(table.userId, table.productId),
  ],
);

export const cmsPages = sqliteTable(
  "cms_pages",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt"),
    contentMarkdown: text("content_markdown").notNull(),
    status: text("status").$type<"draft" | "published">().notNull().default("published"),
    showInFooter: integer("show_in_footer", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("cms_pages_slug_unique").on(table.slug)],
);

export const notificationTemplates = sqliteTable(
  "notification_templates",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull(),
    channel: text("channel").$type<"email" | "sms">().notNull().default("email"),
    name: text("name").notNull(),
    subject: text("subject").notNull(),
    bodyTemplate: text("body_template").notNull(),
    isEnabled: integer("is_enabled", { mode: "boolean" }).notNull().default(true),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("notification_templates_event_channel_unique").on(
      table.eventKey,
      table.channel,
    ),
  ],
);

export const notificationLogs = sqliteTable(
  "notification_logs",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull(),
    channel: text("channel").$type<"email" | "sms">().notNull().default("email"),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    bodyPreview: text("body_preview").notNull(),
    variablesJson: text("variables_json"),
    provider: text("provider").notNull(),
    status: text("status")
      .$type<"queued" | "sent" | "logged_local" | "failed">()
      .notNull()
      .default("queued"),
    errorMessage: text("error_message"),
    attempts: integer("attempts").notNull().default(1),
    nextRetryAt: text("next_retry_at"),
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("notification_logs_created_idx").on(table.createdAt)],
);

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("password_reset_token_hash_unique").on(table.tokenHash)],
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    scopesJson: text("scopes_json").notNull().default("[]"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    lastUsedAt: text("last_used_at"),
    createdByUserId: text("created_by_user_id"),
    createdAt: text("created_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (table) => [uniqueIndex("api_keys_hash_unique").on(table.keyHash)],
);

export const webhookEndpoints = sqliteTable("webhook_endpoints", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  eventsJson: text("events_json").notNull().default("[]"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull(),
    signature: text("signature").notNull(),
    responseStatus: integer("response_status"),
    responseBody: text("response_body"),
    attempts: integer("attempts").notNull().default(1),
    status: text("status").$type<"pending" | "delivered" | "failed">().notNull().default("pending"),
    nextRetryAt: text("next_retry_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("webhook_deliveries_endpoint_idx").on(table.endpointId)],
);

export const featureFlags = sqliteTable("feature_flags", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  category: text("category").notNull().default("commerce"),
  updatedAt: text("updated_at").notNull(),
});

export const giftCards = sqliteTable(
  "gift_cards",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    initialBalanceMinor: integer("initial_balance_minor").notNull(),
    currentBalanceMinor: integer("current_balance_minor").notNull(),
    recipientEmail: text("recipient_email"),
    recipientName: text("recipient_name"),
    note: text("note"),
    expiresAt: text("expires_at"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    issuedByUserId: text("issued_by_user_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("gift_cards_code_unique").on(table.code)],
);

export const giftCardTransactions = sqliteTable(
  "gift_card_transactions",
  {
    id: text("id").primaryKey(),
    giftCardId: text("gift_card_id")
      .notNull()
      .references(() => giftCards.id, { onDelete: "cascade" }),
    orderId: text("order_id").references(() => orders.id, { onDelete: "set null" }),
    deltaMinor: integer("delta_minor").notNull(),
    balanceAfterMinor: integer("balance_after_minor").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("gift_card_tx_card_idx").on(table.giftCardId)],
);

export const loyaltyLedger = sqliteTable(
  "loyalty_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orderId: text("order_id").references(() => orders.id, { onDelete: "set null" }),
    pointsDelta: integer("points_delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: text("reason").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("loyalty_ledger_user_idx").on(table.userId)],
);

export const rateLimits = sqliteTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    resetAt: integer("reset_at").notNull(),
  },
  (table) => [index("rate_limits_reset_at_idx").on(table.resetAt)],
);

export const blockedPhones = sqliteTable("blocked_phones", {
  phone: text("phone").primaryKey(),
  reason: text("reason").notNull(),
  blockedByUserId: text("blocked_by_user_id"),
  createdAt: text("created_at").notNull(),
});

export const paymentSessions = sqliteTable(
  "payment_sessions",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    tranId: text("tran_id").notNull(),
    sessionKey: text("session_key"),
    gatewayUrl: text("gateway_url"),
    amountMinor: integer("amount_minor").notNull(),
    status: text("status").notNull().default("initiated"),
    valId: text("val_id"),
    riskLevel: integer("risk_level"),
    rawSummaryJson: text("raw_summary_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("payment_sessions_tran_id_unique").on(table.tranId),
    index("payment_sessions_order_id_idx").on(table.orderId),
  ],
);

export const sizeCharts = sqliteTable("size_charts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  unitNote: text("unit_note"),
  rowsJson: text("rows_json").notNull().default("[]"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const stockAlerts = sqliteTable(
  "stock_alerts",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: text("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    contact: text("contact").notNull(),
    channel: text("channel").$type<"sms" | "email">().notNull().default("sms"),
    notifiedAt: text("notified_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("stock_alerts_variant_idx").on(table.variantId)],
);

export const redirects = sqliteTable(
  "redirects",
  {
    id: text("id").primaryKey(),
    fromPath: text("from_path").notNull(),
    toPath: text("to_path").notNull(),
    statusCode: integer("status_code").notNull().default(308),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("redirects_from_path_unique").on(table.fromPath)],
);

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt"),
    contentMarkdown: text("content_markdown").notNull(),
    coverImage: text("cover_image"),
    coverAlt: text("cover_alt"),
    authorName: text("author_name").notNull().default("DRIP 4 Studio"),
    categorySlug: text("category_slug"),
    relatedProductSlugsJson: text("related_product_slugs_json").notNull().default("[]"),
    status: text("status").$type<"draft" | "published">().notNull().default("draft"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    publishedAt: text("published_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("posts_slug_unique").on(table.slug),
    index("posts_status_published_idx").on(table.status, table.publishedAt),
  ],
);
