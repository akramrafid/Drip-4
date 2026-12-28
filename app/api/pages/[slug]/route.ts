import { connection, NextResponse } from "next/server";
import { getPublishedCmsPageBySlug } from "@/lib/domain/cms-service";
import { handleApiError } from "@/lib/http/request";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  await connection();
  try {
    const { slug } = await context.params;
    const page = getPublishedCmsPageBySlug(slug);
    if (!page) {
      return NextResponse.json({ error: "Page not found." }, { status: 404 });
    }
    return NextResponse.json({ page });
  } catch (err) {
    return handleApiError(err);
  }
}
