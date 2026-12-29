import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  createCmsPage,
  deleteCmsPage,
  listAllCmsPages,
  updateCmsPage,
} from "@/lib/domain/cms-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const createSchema = z.object({
  title: z.string().min(2).max(120),
  slug: z.string().max(80).optional(),
  excerpt: z.string().max(300).nullable().optional(),
  contentMarkdown: z.string().min(1).max(20000),
  status: z.enum(["draft", "published"]).optional(),
  showInFooter: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  seoTitle: z.string().max(160).nullable().optional(),
  seoDescription: z.string().max(320).nullable().optional(),
});

const patchSchema = createSchema.partial().extend({
  id: z.string().min(1),
});

const deleteSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("cms:manage");
    return NextResponse.json({ pages: listAllCmsPages() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const body = createSchema.parse(await request.json());
    const page = createCmsPage(body);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "cms_page.created",
      entityType: "cms_page",
      entityId: page.id,
      summary: `Created CMS page "${page.title}" (/pages/${page.slug})`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ page }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const { id, ...rest } = patchSchema.parse(await request.json());
    const page = updateCmsPage(id, rest);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "cms_page.updated",
      entityType: "cms_page",
      entityId: page.id,
      summary: `Updated CMS page "${page.title}" (${page.status})`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ page });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const { id } = deleteSchema.parse(await request.json());
    deleteCmsPage(id);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "cms_page.deleted",
      entityType: "cms_page",
      entityId: id,
      summary: `Deleted CMS page ${id}`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
