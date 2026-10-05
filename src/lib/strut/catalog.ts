import type { Body, CategoryGroup, CategoryKey, Item, Outfit, Slot } from "./types";

export const CATS: Record<CategoryKey, { label: string; slot: Slot; group: CategoryGroup }> = {
  tee: { label: "T-shirt", slot: "top", group: "Tops" },
  long: { label: "Long sleeve", slot: "top", group: "Tops" },
  hoodie: { label: "Hoodie", slot: "top", group: "Tops" },
  jacket: { label: "Jacket", slot: "outer", group: "Outerwear" },
  coat: { label: "Coat", slot: "outer", group: "Outerwear" },
  pants: { label: "Trousers", slot: "bottom", group: "Bottoms" },
  shorts: { label: "Shorts", slot: "bottom", group: "Bottoms" },
  skirt: { label: "Skirt", slot: "bottom", group: "Bottoms" },
  dress: { label: "Dress", slot: "full", group: "Dresses" },
  sneaker: { label: "Sneakers", slot: "shoes", group: "Shoes" },
  boot: { label: "Boots", slot: "shoes", group: "Shoes" },
};

export const GROUPS: ("All" | CategoryGroup)[] = ["All", "Tops", "Outerwear", "Bottoms", "Dresses", "Shoes"];

/** Filled silhouettes in a 0 0 100 100 viewBox, used as thumbnail masks */
export const SIL: Record<CategoryKey, string> = {
  tee: "M30 12 L42 8 Q50 16 58 8 L70 12 L90 28 L80 42 L70 36 L70 92 L30 92 L30 36 L20 42 L10 28 Z",
  long: "M30 12 L42 8 Q50 16 58 8 L70 12 L84 30 L92 88 L80 90 L70 44 L70 92 L30 92 L30 44 L20 90 L8 88 L16 30 Z",
  hoodie: "M32 14 Q36 2 50 2 Q64 2 68 14 L84 30 L92 88 L80 90 L70 44 L70 92 L30 92 L30 44 L20 90 L8 88 L16 30 Z",
  jacket: "M30 10 L42 6 L50 20 L58 6 L70 10 L84 28 L92 86 L80 88 L70 42 L70 90 L30 90 L30 42 L20 88 L8 86 L16 28 Z",
  coat: "M30 8 L42 4 L50 18 L58 4 L70 8 L84 26 L90 80 L80 82 L72 44 L78 98 L22 98 L28 44 L20 82 L10 80 L16 26 Z",
  pants: "M28 6 L72 6 L78 96 L58 96 L50 36 L42 96 L22 96 Z",
  shorts: "M24 18 L76 18 L82 70 L56 72 L50 46 L44 72 L18 70 Z",
  skirt: "M34 12 L66 12 L86 88 L14 88 Z",
  dress: "M38 4 L44 4 L50 14 L56 4 L62 4 L64 34 L60 42 L84 96 L16 96 L40 42 L36 34 Z",
  sneaker: "M8 58 L38 54 L50 40 L62 46 Q80 58 94 64 L94 78 L8 78 Z",
  boot: "M22 12 L48 12 L50 52 Q76 58 92 66 L92 82 L22 82 Z",
};

export const SAMPLE: Item[] = (
  [
    { id: "s1", name: "Boxy cotton tee", cat: "tee", color: "#ededed", pattern: "solid" },
    { id: "s2", name: "Breton stripe top", cat: "long", color: "#f2efe8", color2: "#1f2a44", pattern: "stripes" },
    { id: "s3", name: "Ankara print shirt", cat: "tee", color: "#e3762b", color2: "#0f5e63", color3: "#f4d35e", pattern: "wax" },
    { id: "s4", name: "Oversized hoodie", cat: "hoodie", color: "#7d8c74", pattern: "solid" },
    { id: "s5", name: "Rib knit long sleeve", cat: "long", color: "#1c1c1f", pattern: "rib" },
    { id: "s6", name: "Denim trucker jacket", cat: "jacket", color: "#4a6a93", pattern: "denim" },
    { id: "s7", name: "Camel wool coat", cat: "coat", color: "#b98a5a", pattern: "solid" },
    { id: "s8", name: "Olive bomber", cat: "jacket", color: "#4c5233", pattern: "solid" },
    { id: "s9", name: "Straight-leg jeans", cat: "pants", color: "#2f4766", pattern: "denim" },
    { id: "s10", name: "Tailored trousers", cat: "pants", color: "#2d2d32", pattern: "solid" },
    { id: "s11", name: "Cargo pants", cat: "pants", color: "#8b7d5c", pattern: "solid" },
    { id: "s12", name: "Running shorts", cat: "shorts", color: "#151517", pattern: "solid" },
    { id: "s13", name: "Pleated midi skirt", cat: "skirt", color: "#5b2a4a", pattern: "rib" },
    { id: "s14", name: "Satin slip dress", cat: "dress", color: "#d9c19b", pattern: "solid", sheen: true },
    { id: "s15", name: "Gingham sundress", cat: "dress", color: "#c23b3b", pattern: "check" },
    { id: "s16", name: "Court sneakers", cat: "sneaker", color: "#f4f4f5", pattern: "solid" },
    { id: "s17", name: "Chelsea boots", cat: "boot", color: "#1a1412", pattern: "solid", sheen: true },
  ] as Omit<Item, "source">[]
).map((i) => ({ ...i, source: "Sample rack" }));

export const SKIN = ["#f3d4c0", "#e3b493", "#c98e64", "#a86b43", "#8a5534", "#6b3f25", "#4a2a19", "#2f1b10"];
export const HAIR = ["#0f0d0c", "#3b2417", "#6b4428", "#a8743f", "#d8b46a", "#9a9a9a", "#7a1f2b"];

export const DEFAULT_BODY: Body = {
  height: 175,
  shoulders: 1,
  chest: 1,
  waist: 1,
  hips: 1,
  leg: 0.47,
  arms: 1,
  skin: "#a86b43",
  hair: "short",
  hairColor: "#0f0d0c",
  scanned: false,
};

export const DEFAULT_OUTFIT: Outfit = { top: "s1", outer: "s6", bottom: "s9", full: null, shoes: "s16" };
export const EMPTY_OUTFIT: Outfit = { top: null, outer: null, bottom: null, full: null, shoes: null };

/** Put an item on, clearing slots it conflicts with. Wearing it again takes it off. */
export function toggleWear(outfit: Outfit, item: Item): Outfit {
  const slot = CATS[item.cat].slot;
  const next = { ...outfit };
  if (next[slot] === item.id) {
    next[slot] = null;
    return next;
  }
  next[slot] = item.id;
  if (slot === "full") {
    next.top = null;
    next.bottom = null;
  }
  if (slot === "top" || slot === "bottom") next.full = null;
  return next;
}

export function guessCategory(text: string): CategoryKey | null {
  const t = text.toLowerCase();
  const rules: [CategoryKey, RegExp][] = [
    ["hoodie", /hood|sweatshirt/],
    ["dress", /dress|gown|kaftan|bubu|jumpsuit/],
    ["skirt", /skirt/],
    ["shorts", /\bshorts?\b/],
    ["pants", /jean|trouser|pant|chino|jogger|legging|cargo/],
    ["coat", /coat|trench|parka|puffer/],
    ["jacket", /jacket|blazer|bomber|cardigan|gilet/],
    ["boot", /boot/],
    ["sneaker", /sneaker|trainer|shoe|loafer|mule|sandal|heel|slide/],
    ["long", /long.?sleeve|shirt|blouse|sweater|jumper|knit|turtleneck|agbada|kaftan/],
    ["tee", /\btee\b|t-shirt|tshirt|\btop\b|tank|polo|vest|camisole/],
  ];
  for (const [c, r] of rules) if (r.test(t)) return c;
  return null;
}

export function nameFromLink(url: string): string {
  try {
    const u = new URL(url);
    const segs = u.pathname.split("/").filter(Boolean).reverse();
    const seg = segs.find((s) => /[a-z]{3,}/i.test(s) && !/^(p|prd|product|products|item|items|dp|en|us|uk|ng|shop)$/i.test(s));
    if (!seg) return "";
    return decodeURIComponent(seg)
      .replace(/\.(html?|aspx)$/i, "")
      .replace(/[-_+]+/g, " ")
      .replace(/\b\d{4,}\b/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^./, (c) => c.toUpperCase())
      .slice(0, 48);
  } catch {
    return "";
  }
}
