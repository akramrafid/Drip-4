import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function detectImageExtension(buf: Buffer): "png" | "jpg" | "webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpg";
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function isReadOnlyServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY,
  );
}

export function resolveUploadDir(overrideDir?: string): string {
  const configured = overrideDir?.trim() || process.env.UPLOAD_DIR?.trim();
  if (configured) {
    if (path.isAbsolute(configured)) return configured;
    if (isReadOnlyServerlessRuntime()) {
      return path.resolve(path.join(os.tmpdir(), "drip4"), configured);
    }
    return path.resolve(/*turbopackIgnore: true*/ configured);
  }
  if (isReadOnlyServerlessRuntime()) {
    return path.join(os.tmpdir(), "drip4", "uploads");
  }
  return path.resolve(/*turbopackIgnore: true*/ "./data/uploads");
}

export async function processAndSaveImageUpload(
  bytes: Buffer,
  options?: { uploadDir?: string },
): Promise<{
  url: string;
  filename: string;
  width: number;
  height: number;
  size: number;
  fullPath: string;
}> {
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error("Image must be between 1 byte and 5 MB.");
  }
  const detected = detectImageExtension(bytes);
  if (!detected) {
    throw new Error("Only valid PNG, JPEG, and WebP images are permitted.");
  }

  // Rotate from EXIF orientation, bound to 2000px, convert to WebP, and drop metadata (GPS/EXIF).
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize({
      width: 2000,
      height: 2000,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });

  const uploadDir = resolveUploadDir(options?.uploadDir);
  await fs.mkdir(uploadDir, { recursive: true });

  const filename = `drip4-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.webp`;
  const fullPath = path.join(uploadDir, filename);
  await fs.writeFile(fullPath, data);

  return {
    url: `/media/${filename}`,
    filename,
    width: info.width,
    height: info.height,
    size: data.length,
    fullPath,
  };
}
