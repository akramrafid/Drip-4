import { connection, NextResponse } from "next/server";
import { getPublishedProductBySlug } from "@/lib/domain/catalog-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  await connection();
  const { slug } = await context.params;
  const product = getPublishedProductBySlug(slug);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  return NextResponse.json({ product });
}
