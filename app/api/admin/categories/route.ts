import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { categories } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { listAllCategories, slugify } from "@/lib/domain/catalog-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const categorySchema = z.object({
  name: z.string().min(2).max(60),
  slug: z.string().max(60).optional(),
  description: z.string().max(240).optional().nullable(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isVisible: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("products:read");
    return NextResponse.json({ categories: listAllCategories() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");
    const body = categorySchema.parse(await request.json());
    const db = getDb();
    const now = new Date().toISOString();
    const slug = slugify(body.slug || body.name);
    if (!slug) {
      return NextResponse.json({ error: "Invalid category name." }, { status: 400 });
    }
    const id = `cat_${crypto.randomUUID().slice(0, 8)}`;
    db.insert(categories)
      .values({
        id,
        slug,
        name: body.name.trim(),
        description: body.description?.trim() || null,
        sortOrder: body.sortOrder ?? 10,
        isVisible: body.isVisible ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "category.created",
      entityType: "category",
      entityId: id,
      summary: `Created category "${body.name.trim()}"`,
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    const created = db.select().from(categories).where(eq(categories.id, id)).get();
    return NextResponse.json({ category: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
