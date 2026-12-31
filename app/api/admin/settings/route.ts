import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  paymentMethods,
  shippingZones,
  storeSettings,
  taxSettings,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { ensureSeededOnce, getStoreSettingsMap } from "@/lib/domain/catalog-service";
import { getTaxConfig, OrderError } from "@/lib/domain/orders-service";
import { isManualPaymentMethodReady } from "@/lib/domain/payments-config";
import { storeSettingsPatchSchema } from "@/lib/domain/store-settings";
import { getAddressHeader } from "@/lib/env";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const patchSettingsSchema = z.object({
  store: storeSettingsPatchSchema.optional(),
  tax: z
    .object({
      enabled: z.boolean(),
      mode: z.enum(["inclusive", "exclusive"]),
      rateBps: z.number().int().min(0).max(5000),
      applyToShipping: z.boolean(),
      label: z.string().min(1).max(40),
    })
    .optional(),
  shippingZones: z
    .array(
      z.object({
        id: z.string().optional(),
        code: z.string().min(2).max(40),
        name: z.string().min(2).max(80),
        areas: z.array(z.string().max(60)).optional(),
        methodType: z.enum(["flat_rate", "local_pickup"]),
        rateMinor: z.number().int().min(0).max(5000000),
        freeShippingThresholdMinor: z.number().int().min(0).nullable(),
        estimatedDays: z.string().min(1).max(60),
        instructions: z.string().max(300).nullable().optional(),
        isActive: z.boolean(),
        sortOrder: z.number().int().min(0).max(100).optional(),
      }),
    )
    .optional(),
  paymentMethods: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(2).max(80),
        description: z.string().max(300),
        instructions: z.string().max(500).nullable().optional(),
        accountDetails: z.string().max(300).nullable().optional(),
        accountType: z.enum(["payment", "send_money", "bank"]).nullable().optional(),
        requiresReference: z.boolean(),
        isEnabled: z.boolean(),
        sandboxMode: z.boolean(),
      }),
    )
    .optional(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("settings:read");
    ensureSeededOnce();
    const db = getDb();
    const store = getStoreSettingsMap();
    const tax = getTaxConfig();
    const zones = db
      .select()
      .from(shippingZones)
      .orderBy(asc(shippingZones.sortOrder))
      .all()
      .map((z) => {
        let areas: string[] = [];
        try {
          areas = JSON.parse(z.areasJson);
        } catch {
          areas = [];
        }
        return { ...z, areas };
      });
    const payments = db
      .select()
      .from(paymentMethods)
      .orderBy(asc(paymentMethods.sortOrder))
      .all();

    return NextResponse.json({
      store,
      tax,
      shippingZones: zones,
      paymentMethods: payments,
      providerEnvStatus: {
        sslcommerzConfigured: Boolean(
          process.env.SSLCOMMERZ_STORE_ID?.trim() &&
            process.env.SSLCOMMERZ_STORE_PASSWD?.trim(),
        ),
      },
      shopperAddressKnown: getAddressHeader() !== null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("settings:write");
    const body = patchSettingsSchema.parse(await request.json());
    const db = getDb();
    const now = new Date().toISOString();

    if (body.store) {
      for (const [key, value] of Object.entries(body.store)) {
        const existing = db
          .select()
          .from(storeSettings)
          .where(eq(storeSettings.key, key))
          .get();
        if (existing) {
          db.update(storeSettings)
            .set({ value, updatedAt: now })
            .where(eq(storeSettings.key, key))
            .run();
        } else {
          db.insert(storeSettings).values({ key, value, updatedAt: now }).run();
        }
      }
    }

    if (body.tax) {
      const existing = db
        .select()
        .from(taxSettings)
        .where(eq(taxSettings.id, "default"))
        .get();
      if (existing) {
        db.update(taxSettings)
          .set({ ...body.tax, updatedAt: now })
          .where(eq(taxSettings.id, "default"))
          .run();
      } else {
        db.insert(taxSettings)
          .values({ id: "default", ...body.tax, updatedAt: now })
          .run();
      }
    }

    if (body.shippingZones) {
      for (let i = 0; i < body.shippingZones.length; i++) {
        const zItem = body.shippingZones[i];
        if (zItem.id) {
          const existingZone = db
            .select()
            .from(shippingZones)
            .where(eq(shippingZones.id, zItem.id))
            .get();
          const areasJson =
            zItem.areas !== undefined
              ? JSON.stringify(zItem.areas)
              : (existingZone?.areasJson ?? JSON.stringify(["*"]));
          const instructions =
            zItem.instructions !== undefined
              ? zItem.instructions
              : (existingZone?.instructions ?? null);

          db.update(shippingZones)
            .set({
              name: zItem.name.trim(),
              code: zItem.code.trim().toLowerCase(),
              areasJson,
              methodType: zItem.methodType,
              rateMinor: zItem.rateMinor,
              freeShippingThresholdMinor: zItem.freeShippingThresholdMinor,
              estimatedDays: zItem.estimatedDays.trim(),
              instructions,
              isActive: zItem.isActive,
              sortOrder: zItem.sortOrder ?? i + 1,
              updatedAt: now,
            })
            .where(eq(shippingZones.id, zItem.id))
            .run();
        } else {
          const areasJson = JSON.stringify(zItem.areas ?? ["*"]);
          db.insert(shippingZones)
            .values({
              id: `zone_${crypto.randomUUID().slice(0, 8)}`,
              code: zItem.code.trim().toLowerCase(),
              name: zItem.name.trim(),
              areasJson,
              methodType: zItem.methodType,
              rateMinor: zItem.rateMinor,
              freeShippingThresholdMinor: zItem.freeShippingThresholdMinor,
              estimatedDays: zItem.estimatedDays.trim(),
              instructions: zItem.instructions ?? null,
              isActive: zItem.isActive,
              sortOrder: zItem.sortOrder ?? i + 1,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
      }
    }

    if (body.paymentMethods) {
      for (const pm of body.paymentMethods) {
        const existingPm = db
          .select()
          .from(paymentMethods)
          .where(eq(paymentMethods.id, pm.id))
          .get();
        if (!existingPm) continue;
        const nextAccountDetails = pm.accountDetails ?? null;
        const nextAccountType =
          pm.accountType !== undefined ? pm.accountType : existingPm.accountType;
        const nextInstructions = pm.instructions ?? null;

        // Task 3.4: Refuse to switch on manual bKash/Nagad until a real number and account type are filled in
        if (
          pm.isEnabled &&
          !isManualPaymentMethodReady({
            code: existingPm.code,
            accountDetails: nextAccountDetails,
            accountType: nextAccountType,
            instructions: nextInstructions,
          })
        ) {
          throw new OrderError(
            `Cannot enable ${pm.name} until you enter a valid mobile number (without placeholder text) and choose Payment or Send Money.`,
            400,
          );
        }

        db.update(paymentMethods)
          .set({
            name: pm.name.trim(),
            description: pm.description.trim(),
            instructions: nextInstructions,
            accountDetails: nextAccountDetails,
            accountType: nextAccountType,
            requiresReference: pm.requiresReference,
            isEnabled: pm.isEnabled,
            sandboxMode: pm.sandboxMode,
            updatedAt: now,
          })
          .where(eq(paymentMethods.id, pm.id))
          .run();
      }
    }

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "settings.updated",
      entityType: "settings",
      summary: `Updated store configuration (${Object.keys(body).join(", ")})`,
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
