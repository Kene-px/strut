"use client";

import * as React from "react";
import { ExternalLink, ImageIcon, Link, Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, NativeSelect } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import type { ProductInfo } from "@/lib/product";
import { CATS, GROUPS, guessCategory, nameFromLink, SIL, toggleWear } from "@/lib/strut/catalog";
import { dominantColor, downscaleToDataURL, fileToImage, loadImage, shadeHex, thumbURL } from "@/lib/strut/fabric";
import type { CategoryKey, Item, Outfit, Pattern, Slot } from "@/lib/strut/types";
import { cn, hostOf } from "@/lib/utils";

const PATTERNS: { value: Pattern; label: string }[] = [
  { value: "solid", label: "Plain" },
  { value: "print", label: "Use photo as print" },
  { value: "stripes", label: "Stripes" },
  { value: "check", label: "Gingham" },
  { value: "denim", label: "Denim" },
  { value: "rib", label: "Rib knit" },
  { value: "wax", label: "Wax print" },
];

const COLOR_WORDS: Record<string, string> = {
  black: "#1a1a1c", white: "#f2f2f2", grey: "#8a8a90", gray: "#8a8a90", navy: "#1f2a44", blue: "#3b5b9a", red: "#b3302f",
  green: "#3f6b43", olive: "#5b5f3a", khaki: "#a39470", beige: "#d6c3a3", cream: "#efe6d2", brown: "#6b4428", tan: "#b08b62",
  pink: "#e29bb0", purple: "#6b3f8a", yellow: "#e6c34a", orange: "#e0782f", burgundy: "#6d1f2b", camel: "#b98a5a",
};

export function WardrobePanel({
  items,
  custom,
  saveCustom,
  outfit,
  setOutfit,
}: {
  items: Item[];
  custom: Item[];
  saveCustom: (next: Item[]) => void;
  outfit: Outfit;
  setOutfit: React.Dispatch<React.SetStateAction<Outfit>>;
}) {
  const toast = useToast();
  const [group, setGroup] = React.useState<(typeof GROUPS)[number]>("All");
  const [src, setSrc] = React.useState("all");

  const byId = React.useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const worn = new Set(Object.values(outfit).filter(Boolean) as string[]);
  const sources = Array.from(new Set(items.map((i) => i.source)));
  const list = items.filter((i) => (group === "All" || CATS[i.cat].group === group) && (src === "all" || i.source === src));
  const wearing = (["top", "outer", "full", "bottom", "shoes"] as Slot[]).map((s) => (outfit[s] ? byId.get(outfit[s]!) : undefined)).filter(Boolean) as Item[];

  const wear = (it: Item) => setOutfit((o) => toggleWear(o, it));
  const remove = (it: Item) => {
    saveCustom(custom.filter((c) => c.id !== it.id));
    setOutfit((o) => {
      const n = { ...o };
      (Object.keys(n) as Slot[]).forEach((k) => n[k] === it.id && (n[k] = null));
      return n;
    });
    toast("Removed", it.name);
  };
  const add = (it: Item) => {
    saveCustom([it, ...custom]);
    setOutfit((o) => toggleWear(o, it));
    toast("Added and trying on", it.name);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Wearing</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-1.5">
            {wearing.length === 0 && <span className="text-muted-foreground text-[13px]">Nothing on. Pick pieces from the rack below.</span>}
            {wearing.map((it) => (
              <Badge key={it.id} variant="secondary" className="h-[26px] pr-1">
                <span className="size-2.5 rounded-[3px]" style={{ background: it.color }} />
                {it.name}
                <button
                  type="button"
                  aria-label={`Take off ${it.name}`}
                  onClick={() => wear(it)}
                  className="text-muted-foreground hover:text-foreground hover:bg-accent grid size-[18px] place-items-center rounded"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      <AddFromStore onAdd={add} />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle>Rack</CardTitle>
          <NativeSelect aria-label="Filter by store" value={src} onChange={(e) => setSrc(e.target.value)} className="w-40 [&_select]:h-8 [&_select]:text-xs">
            <option value="all">All stores</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </NativeSelect>
        </CardHeader>
        <CardContent>
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
            {GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(g)}
                className="text-muted-foreground hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary h-7 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              >
                {g}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {list.length === 0 && <p className="text-muted-foreground col-span-2 text-[13px]">No pieces match these filters.</p>}
            {list.map((it) => (
              <ItemCard key={it.id} item={it} worn={worn.has(it.id)} onWear={() => wear(it)} onRemove={it.custom ? () => remove(it) : undefined} />
            ))}
          </div>
        </CardContent>
      </Card>
    </>
  );
}

function ItemCard({ item, worn, onWear, onRemove }: { item: Item; worn: boolean; onWear: () => void; onRemove?: () => void }) {
  const mask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='${SIL[item.cat]}'/></svg>`)}")`;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={worn}
      aria-label={`${worn ? "Take off" : "Wear"} ${item.name}`}
      onClick={onWear}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onWear();
        }
      }}
      className="hover:border-ring/60 aria-pressed:border-primary relative flex flex-col overflow-hidden rounded-lg border text-left transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]"
    >
      <div className="relative grid aspect-square max-w-full place-items-center bg-[#111113]">
        {item.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.photo} alt="" className="size-full object-cover" />
        ) : (
          <div className="silhouette size-[72%]" style={{ WebkitMaskImage: mask, maskImage: mask, backgroundImage: `url(${thumbURL(item)})` }} />
        )}
        {worn && (
          <Badge className="absolute top-2 left-2">
            <span className="bg-success size-1.5 rounded-full" /> Wearing
          </Badge>
        )}
        <div className="absolute top-1.5 right-1.5 flex gap-1">
          {item.link && (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              title="Open product page"
              aria-label="Open product page"
              onClick={(e) => e.stopPropagation()}
              className="bg-background/80 grid size-[26px] place-items-center rounded-md border"
            >
              <ExternalLink className="size-3.5" />
            </a>
          )}
          {onRemove && (
            <button
              type="button"
              title="Remove from wardrobe"
              aria-label={`Remove ${item.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="bg-background/80 grid size-[26px] place-items-center rounded-md border"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
        <span className="truncate text-[13px] font-medium">{item.name}</span>
        <span className="text-muted-foreground truncate text-[11px]">
          {item.source} · {CATS[item.cat].label}
          {item.price ? ` · ${item.price}` : ""}
        </span>
      </div>
    </div>
  );
}

function AddFromStore({ onAdd }: { onAdd: (it: Item) => void }) {
  const toast = useToast();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [link, setLink] = React.useState("");
  const [name, setName] = React.useState("");
  const [cat, setCat] = React.useState<CategoryKey>("tee");
  const [pattern, setPattern] = React.useState<Pattern>("solid");
  const [color, setColor] = React.useState("#3b5b7a");
  const [colorHint, setColorHint] = React.useState("Set from photo");
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [price, setPrice] = React.useState<string | null>(null);
  const [reading, setReading] = React.useState(false);
  const [drag, setDrag] = React.useState(false);

  const applyPhoto = React.useCallback((img: HTMLImageElement) => {
    setPhoto(downscaleToDataURL(img));
    setColor(dominantColor(img));
    setColorHint("From photo");
  }, []);

  const readLink = async (raw = link) => {
    const url = raw.trim();
    if (!/^https?:\/\//i.test(url)) {
      toast("Check the product link", "It should start with https://");
      return;
    }
    setReading(true);
    try {
      const res = await fetch(`/api/product?url=${encodeURIComponent(url)}`);
      const data = (await res.json()) as ProductInfo & { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't read that page.");
      const n = data.name || nameFromLink(url);
      setName(n);
      const g = guessCategory([n, data.category, data.description].filter(Boolean).join(" "));
      if (g) setCat(g);
      if (data.price) setPrice(formatPrice(data.price, data.currency));
      if (data.image) {
        try {
          const img = await loadImage(`/api/image?url=${encodeURIComponent(data.image)}`);
          applyPhoto(img);
        } catch {
          toast("Found the product, but not its photo", "Add the photo yourself to match the colour.");
        }
      }
      if (data.color) {
        const word = Object.keys(COLOR_WORDS).find((w) => data.color!.toLowerCase().includes(w));
        if (word && !data.image) {
          setColor(COLOR_WORDS[word]);
          setColorHint(`From “${data.color}”`);
        }
      }
      toast("Product found", [n, data.source].filter(Boolean).join(" · "));
    } catch (e) {
      const n = nameFromLink(url);
      if (n && !name) setName(n);
      const g = guessCategory(n + " " + url);
      if (g) setCat(g);
      toast("Couldn't read that store automatically", `${(e as Error).message} Add the photo yourself.`);
    } finally {
      setReading(false);
    }
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    try {
      const { img } = await fileToImage(f);
      applyPhoto(img);
    } catch {
      toast("That file isn't an image", "Choose a JPG, PNG or WebP photo.");
    }
  };

  // paste an image anywhere on the page while this form is visible
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files || []).find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        onFile(f);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  const reset = () => {
    setLink("");
    setName("");
    setCat("tee");
    setPattern("solid");
    setPhoto(null);
    setPrice(null);
    setColorHint("Set from photo");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = link.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      toast("Check the product link", "It should start with https://");
      return;
    }
    if (pattern === "print" && !photo) {
      toast("Add a product photo first", "The print option puts the photo on the garment.");
      return;
    }
    onAdd({
      id: "c" + Date.now().toString(36),
      custom: true,
      name: name.trim() || nameFromLink(url) || CATS[cat].label,
      cat,
      color,
      color2: pattern === "wax" ? shadeHex(color, -0.55) : "#f5f5f4",
      color3: "#f4d35e",
      pattern,
      link: url || null,
      source: hostOf(url) || "My uploads",
      photo,
      price,
    });
    reset();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add from a store</CardTitle>
        <CardDescription>Paste a product link from any marketplace. Strut reads the name, photo and price, then builds the garment.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="p-link">Product link</Label>
            <div className="flex gap-2">
              <Input
                id="p-link"
                type="url"
                placeholder="https://store.com/products/linen-shirt"
                autoComplete="off"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onPaste={(e) => {
                  const t = e.clipboardData.getData("text").trim();
                  if (/^https?:\/\//i.test(t)) {
                    e.preventDefault();
                    setLink(t);
                    readLink(t);
                  }
                }}
              />
              <Button type="button" variant="secondary" disabled={reading || !link.trim()} onClick={() => readLink()}>
                {reading ? <Loader2 className="animate-spin" /> : <Link />}
                Read
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Product photo</span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                onFile(e.dataTransfer.files[0]);
              }}
              className={cn(
                "text-muted-foreground hover:border-ring hover:text-foreground flex min-w-0 items-center gap-3 rounded-lg border border-dashed p-3 text-left text-[13px] transition-colors",
                drag && "border-ring text-foreground",
              )}
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" className="size-12 flex-none rounded-md object-cover" />
              ) : (
                <span className="bg-muted grid size-12 flex-none place-items-center rounded-md">
                  <ImageIcon className="size-[18px]" />
                </span>
              )}
              {photo ? "Photo added. Click to replace." : "Click, drop or paste the product image"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="p-name">Name</Label>
              <Input
                id="p-name"
                placeholder="Linen shirt"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  const g = guessCategory(name);
                  if (g) setCat(g);
                }}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="p-cat">Type</Label>
              <NativeSelect id="p-cat" value={cat} onChange={(e) => setCat(e.target.value as CategoryKey)}>
                {(Object.keys(CATS) as CategoryKey[]).map((k) => (
                  <option key={k} value={k}>
                    {CATS[k].label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="p-pattern">Fabric</Label>
              <NativeSelect id="p-pattern" value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
                {PATTERNS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="p-color">Colour</Label>
              <div className="flex items-center gap-2">
                <input
                  id="p-color"
                  type="color"
                  value={color}
                  onChange={(e) => {
                    setColor(e.target.value);
                    setColorHint("Custom");
                  }}
                  className="border-input size-9 flex-none cursor-pointer rounded-md border bg-transparent p-1"
                />
                <span className="text-muted-foreground truncate text-xs">{colorHint}</span>
              </div>
            </div>
          </div>

          <Button type="submit">
            <Plus /> Add and try on
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function formatPrice(price: string, currency: string | null): string {
  const n = Number(price);
  if (currency && Number.isFinite(n)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
    } catch {
      /* unknown currency code */
    }
  }
  return currency ? `${currency} ${price}` : price;
}
