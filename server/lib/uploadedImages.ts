import fs from "fs";
import path from "path";

/**
 * Local uploaded files: where they may live, what they may be called, how they are served.
 *
 * Visitors send image addresses like "/uploads/business-photos/<account>/<file>.jpg". Only
 * those are read from disk: an address outside the uploads folder (../../etc/passwd,
 * /dev/zero, the app's .env) is refused instead of being read.
 */

export const uploadsRoot = () => path.resolve(process.cwd(), "uploads");

const IMAGE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp",
};

const MAX_LOCAL_IMAGE_BYTES = 20 * 1024 * 1024;

/** Reads "/uploads/…/<name>.<image ext>" from the uploads folder; null for anything else or a missing file. */
export function readUploadedImage(imageUrl: string): { buffer: Buffer; mimeType: string } | null {
  if (typeof imageUrl !== "string" || !imageUrl.startsWith("/uploads/")) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(imageUrl.split(/[?#]/)[0].slice("/uploads/".length));
  } catch {
    return null;
  }
  const root = uploadsRoot();
  const filePath = path.resolve(root, relative);
  if (!filePath.startsWith(root + path.sep)) return null;
  const mimeType = IMAGE_TYPES[path.extname(filePath).toLowerCase()];
  if (!mimeType) return null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_LOCAL_IMAGE_BYTES) return null;
    return { buffer: fs.readFileSync(filePath), mimeType };
  } catch {
    return null;
  }
}

/**
 * File extension for an uploaded image, decided by its first bytes (not by the name or the
 * type the browser claims). null = not an image we accept.
 */
export function imageExtensionFromBytes(buffer: Buffer): ".jpg" | ".png" | ".gif" | ".webp" | null {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return ".jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ".png";
  if (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a") return ".gif";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return ".webp";
  return null;
}

/** An account id is safe to use as a folder name (no slashes, no dots). */
export function isSafeFolderName(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

// Files under /uploads that a browser may show in place. Everything else (HTML, SVG, scripts,
// unknown types) is sent as a download, so an uploaded page can never run on the portal's address.
const INLINE_TYPES = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp", ".ico", ".pdf",
  ".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".webm", ".mov"]);

export function uploadsStaticHeaders(res: { setHeader(name: string, value: string): void }, filePath: string): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!INLINE_TYPES.has(path.extname(filePath).toLowerCase())) {
    res.setHeader("Content-Disposition", "attachment");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  }
}
