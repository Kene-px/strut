import { FetchError, safeFetch } from "@/lib/safe-fetch";

export const runtime = "nodejs";

/**
 * GET /api/image?url=<image> streams a product image through this site so the
 * browser can read its pixels (for colour matching and prints) without CORS errors.
 */
export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url");
  if (!url) return new Response("Missing url", { status: 400 });
  try {
    const { body, res } = await safeFetch(url, { accept: "image/avif,image/webp,image/png,image/jpeg,image/*", maxBytes: 8 * 1024 * 1024 });
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/") || type.includes("svg")) return new Response("Not an image", { status: 415 });
    return new Response(body as unknown as BodyInit, {
      headers: { "content-type": type, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" },
    });
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError(500, "Image fetch failed");
    return new Response(err.message, { status: err.status });
  }
}
