import { parseProduct } from "@/lib/product";
import { FetchError, safeFetch } from "@/lib/safe-fetch";

export const runtime = "nodejs";

/** GET /api/product?url=<product page> → ProductInfo JSON */
export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url");
  if (!url) return Response.json({ error: "Add a product link." }, { status: 400 });
  try {
    const { body, finalUrl, res } = await safeFetch(url, {
      accept: "text/html,application/xhtml+xml",
      maxBytes: 3 * 1024 * 1024,
    });
    const type = res.headers.get("content-type") || "";
    if (!/html|xml/i.test(type)) return Response.json({ error: "That link isn't a web page." }, { status: 422 });
    const html = new TextDecoder("utf-8").decode(body);
    const info = parseProduct(html, finalUrl);
    if (!info.name && !info.image) {
      return Response.json(
        { error: "No product details found on that page. The store may load them with JavaScript; add the photo yourself." },
        { status: 422 },
      );
    }
    return Response.json(info, { headers: { "cache-control": "public, max-age=3600" } });
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError(500, "Something went wrong reading that page.");
    return Response.json({ error: err.message }, { status: err.status });
  }
}
