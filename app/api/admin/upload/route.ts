import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/domain/audit";
import { MAX_UPLOAD_BYTES, processAndSaveImageUpload } from "@/lib/media/upload";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Image must be between 1 byte and 5 MB." },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    let saved: Awaited<ReturnType<typeof processAndSaveImageUpload>>;
    try {
      saved = await processAndSaveImageUpload(bytes);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Could not process uploaded image." },
        { status: 400 },
      );
    }

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "media.uploaded",
      entityType: "media",
      entityId: saved.filename,
      summary: `Uploaded product image ${saved.filename} (${saved.width}×${saved.height}, ${Math.round(saved.size / 1024)} KB)`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        url: saved.url,
        filename: saved.filename,
        width: saved.width,
        height: saved.height,
        size: saved.size,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
