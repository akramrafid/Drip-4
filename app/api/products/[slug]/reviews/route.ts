import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { getPublishedProductBySlug } from "@/lib/domain/catalog-service";
import {
  listApprovedProductReviews,
  submitProductReview,
} from "@/lib/domain/reviews-service";
import {
  assertSameOrigin,
  getClientIp,
  getCurrentUser,
  handleApiError,
} from "@/lib/http/request";

const reviewSchema = z.object({
  authorName: z.string().min(2, "Enter your name.").max(80),
  authorEmail: z.string().email("Enter a valid email address."),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(120).optional().nullable(),
  body: z.string().min(6, "Write a short review (at least 6 characters).").max(1500),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  await connection();
  try {
    const { slug } = await context.params;
    const product = getPublishedProductBySlug(slug);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    const data = listApprovedProductReviews(product.id);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`review:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many review submissions. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const { slug } = await context.params;
    const product = getPublishedProductBySlug(slug);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    const user = await getCurrentUser();
    const body = reviewSchema.parse(await request.json());

    const review = submitProductReview({
      productId: product.id,
      userId: user?.id ?? null,
      authorName: user?.fullName || body.authorName,
      authorEmail: user?.email || body.authorEmail,
      rating: body.rating,
      title: body.title,
      body: body.body,
    });

    return NextResponse.json(
      {
        review: {
          id: review.id,
          authorName: review.authorName,
          rating: review.rating,
          title: review.title,
          body: review.body,
          verifiedPurchase: review.verifiedPurchase,
          status: review.status,
          createdAt: review.createdAt,
        },
        message: "Thank you! Your review has been submitted for moderation.",
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
