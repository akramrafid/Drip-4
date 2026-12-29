import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  createBlogPost,
  deleteBlogPost,
  listAllPostsAdmin,
  updateBlogPost,
} from "@/lib/domain/blog-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const createPostSchema = z.object({
  title: z.string().min(2).max(160),
  slug: z.string().max(100).optional(),
  excerpt: z.string().max(320).nullable().optional(),
  contentMarkdown: z.string().min(1).max(30000),
  coverImage: z.string().max(500).nullable().optional(),
  coverAlt: z.string().max(200).nullable().optional(),
  authorName: z.string().min(1).max(80).optional(),
  categorySlug: z.string().max(60).nullable().optional(),
  relatedProductSlugs: z.array(z.string().max(80)).max(6).optional(),
  status: z.enum(["draft", "published"]).optional(),
  seoTitle: z.string().max(160).nullable().optional(),
  seoDescription: z.string().max(320).nullable().optional(),
});

const patchPostSchema = createPostSchema.partial().extend({
  id: z.string().min(1),
});

const deletePostSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("cms:manage");
    return NextResponse.json({ posts: listAllPostsAdmin() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const body = createPostSchema.parse(await request.json());
    const post = createBlogPost(body);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "blog_post.created",
      entityType: "blog_post",
      entityId: post.id,
      summary: `Created blog post "${post.title}" (/blog/${post.slug})`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ post }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const { id, ...rest } = patchPostSchema.parse(await request.json());
    const post = updateBlogPost(id, rest);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "blog_post.updated",
      entityType: "blog_post",
      entityId: post.id,
      summary: `Updated blog post "${post.title}" (${post.status})`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ post });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("cms:manage");
    const { id } = deletePostSchema.parse(await request.json());
    deleteBlogPost(id);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "blog_post.deleted",
      entityType: "blog_post",
      entityId: id,
      summary: `Deleted blog post ${id}`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
