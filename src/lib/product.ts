/**
 * Pulls product details out of a store's HTML. Most stores embed schema.org
 * Product data (JSON-LD) for search engines; Open Graph tags are the fallback.
 */
export interface ProductInfo {
  url: string;
  name: string | null;
  image: string | null;
  images: string[];
  price: string | null;
  currency: string | null;
  brand: string | null;
  color: string | null;
  category: string | null;
  description: string | null;
  source: string;
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
function decode(s: string): string {
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .trim();
}

function str(v: Json | undefined): string | null {
  if (v == null) return null;
  if (typeof v === "string") return decode(v) || null;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return str(v[0]);
  if (typeof v === "object") return str((v as Record<string, Json>).name ?? (v as Record<string, Json>)["@value"]);
  return null;
}

function imagesFrom(v: Json | undefined): string[] {
  if (v == null) return [];
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(imagesFrom);
  if (typeof v === "object") {
    const o = v as Record<string, Json>;
    return imagesFrom(o.url ?? o.contentUrl ?? o["@id"]);
  }
  return [];
}

function isProduct(o: Record<string, Json>): boolean {
  const t = o["@type"];
  const types = Array.isArray(t) ? t : [t];
  return types.some((x) => typeof x === "string" && /^(Product|ProductGroup|IndividualProduct)$/i.test(x));
}

function findProducts(node: Json, out: Record<string, Json>[] = []): Record<string, Json>[] {
  if (Array.isArray(node)) node.forEach((n) => findProducts(n, out));
  else if (node && typeof node === "object") {
    const o = node as Record<string, Json>;
    if (isProduct(o)) out.push(o);
    for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) if (o[k]) findProducts(o[k], out);
  }
  return out;
}

function offerPrice(offers: Json | undefined): { price: string | null; currency: string | null } {
  if (!offers) return { price: null, currency: null };
  const list = Array.isArray(offers) ? offers : [offers];
  for (const off of list) {
    if (!off || typeof off !== "object" || Array.isArray(off)) continue;
    const o = off as Record<string, Json>;
    const price = str(o.price ?? o.lowPrice ?? (o.priceSpecification as Record<string, Json> | undefined)?.price);
    const currency = str(o.priceCurrency ?? (o.priceSpecification as Record<string, Json> | undefined)?.priceCurrency);
    if (price) return { price, currency };
    if (o.offers) return offerPrice(o.offers);
  }
  return { price: null, currency: null };
}

function meta(html: string, key: string): string | null {
  const esc = key.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");
  const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${esc}["'][^>]*content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${esc}["']`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? decode(m[1]) || null : null;
}

function absolute(u: string | null, base: string): string | null {
  if (!u) return null;
  try {
    return new URL(u, base).toString();
  } catch {
    return null;
  }
}

export function parseProduct(html: string, url: string): ProductInfo {
  const products: Record<string, Json>[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1].trim().replace(/^<!--|-->$/g, "");
    try {
      findProducts(JSON.parse(raw) as Json, products);
    } catch {
      // some stores ship invalid JSON-LD; skip it
    }
  }
  const p = products[0];
  // ProductGroup holds variants in hasVariant; take the first variant's offers if needed
  const variant = p && Array.isArray(p.hasVariant) ? (p.hasVariant[0] as Record<string, Json>) : undefined;

  const images = [
    ...(p ? imagesFrom(p.image) : []),
    ...(variant ? imagesFrom(variant.image) : []),
    meta(html, "og:image:secure_url"),
    meta(html, "og:image"),
    meta(html, "twitter:image"),
  ]
    .map((u) => absolute(u, url))
    .filter((u): u is string => !!u)
    .filter((u, i, a) => a.indexOf(u) === i)
    .slice(0, 8);

  const fromOffer = offerPrice(p?.offers ?? variant?.offers);
  const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const name = str(p?.name) || meta(html, "og:title") || meta(html, "twitter:title") || (titleTag ? decode(titleTag[1]) : null);

  let source = "";
  try {
    source = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* noop */
  }

  return {
    url,
    name: name ? name.slice(0, 120) : null,
    image: images[0] ?? null,
    images,
    price: fromOffer.price || meta(html, "product:price:amount") || meta(html, "og:price:amount"),
    currency: fromOffer.currency || meta(html, "product:price:currency") || meta(html, "og:price:currency"),
    brand: str(p?.brand) || meta(html, "product:brand") || meta(html, "og:site_name"),
    color: str(p?.color ?? variant?.color) || meta(html, "product:color"),
    category: str(p?.category) || meta(html, "product:category"),
    description: (str(p?.description) || meta(html, "og:description"))?.slice(0, 300) ?? null,
    source,
  };
}
