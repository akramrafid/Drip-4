import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function detectImageExtension(buf: Buffer): "png" | "jpg" | "webp" | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpg";
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be between 1 byte and 5 MB." },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = detectImageExtension(bytes);
    if (!ext) {
      return NextResponse.json(
        { error: "Only valid PNG, JPEG, and WebP images are permitted." },
        { status: 400 },
      );
    }

    const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
    fs.mkdirSync(uploadsDir, { recursive: true });
    const filename = `drip4-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
    const fullPath = path.join(uploadsDir, filename);
    fs.writeFileSync(fullPath, bytes);

    const url = `/uploads/${filename}`;

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "media.uploaded",
      entityType: "media",
      entityId: filename,
      summary: `Uploaded product image ${filename} (${Math.round(file.size / 1024)} KB)`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ url, filename, size: file.size }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
