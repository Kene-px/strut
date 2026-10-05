import * as THREE from "three";
import { clamp } from "@/lib/utils";
import type { Item, Pattern } from "./types";

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shadeHex(hex: string, f: number): string {
  const m = (v: number) => clamp(Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)), 0, 255);
  return "#" + hexToRgb(hex).map((v) => m(v).toString(16).padStart(2, "0")).join("");
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const d = ctx.getImageData(0, 0, w, h);
  const a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    a[i] += n;
    a[i + 1] += n;
    a[i + 2] += n;
  }
  ctx.putImageData(d, 0, 0);
}

type PatternSpec = Pick<Item, "color" | "color2" | "color3"> & { pattern: Pattern };

/** A 256px repeating tile for the item's fabric */
export function patternCanvas(item: PatternSpec): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  const col = item.color;
  const c2 = item.color2 || "#f5f5f4";
  x.fillStyle = col;
  x.fillRect(0, 0, 256, 256);
  switch (item.pattern) {
    case "stripes":
      x.fillStyle = c2;
      x.fillRect(0, 0, 256, 56);
      x.fillRect(0, 128, 256, 56);
      noise(x, 256, 256, 10);
      break;
    case "check":
      x.fillStyle = "#f7f3ee";
      x.fillRect(0, 0, 256, 256);
      x.globalAlpha = 0.55;
      x.fillStyle = col;
      for (let i = 0; i < 4; i++) {
        x.fillRect(i * 64, 0, 32, 256);
        x.fillRect(0, i * 64, 256, 32);
      }
      x.globalAlpha = 1;
      noise(x, 256, 256, 8);
      break;
    case "denim":
      noise(x, 256, 256, 26);
      x.strokeStyle = shadeHex(col, 0.22);
      x.globalAlpha = 0.35;
      x.lineWidth = 1.2;
      for (let i = -256; i < 256; i += 5) {
        x.beginPath();
        x.moveTo(i, 256);
        x.lineTo(i + 256, 0);
        x.stroke();
      }
      x.globalAlpha = 1;
      break;
    case "rib":
      for (let i = 0; i < 256; i += 10) {
        x.fillStyle = shadeHex(col, -0.25);
        x.fillRect(i, 0, 3, 256);
        x.fillStyle = shadeHex(col, 0.08);
        x.fillRect(i + 5, 0, 2, 256);
      }
      noise(x, 256, 256, 8);
      break;
    case "wax": {
      const c3 = item.color3 || "#f4d35e";
      x.fillStyle = c2;
      x.fillRect(0, 0, 256, 256);
      const dot = (cx: number, cy: number) => {
        const ring = (r: number, fill: string) => {
          x.fillStyle = fill;
          x.beginPath();
          x.arc(cx, cy, r, 0, Math.PI * 2);
          x.fill();
        };
        ring(46, col);
        ring(30, c3);
        ring(18, c2);
        ring(8, col);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          x.fillStyle = c3;
          x.beginPath();
          x.arc(cx + Math.cos(a) * 56, cy + Math.sin(a) * 56, 4, 0, Math.PI * 2);
          x.fill();
        }
      };
      for (const [px, py] of [[64, 64], [192, 192], [192, -64], [-64, 192], [192, 320], [320, 192], [-64, -64], [320, 320], [64, 320], [320, 64]]) dot(px, py);
      noise(x, 256, 256, 6);
      break;
    }
    default:
      noise(x, 256, 256, 9);
  }
  return c;
}

const thumbCache = new Map<string, string>();
export function thumbURL(item: Item): string {
  if (typeof document === "undefined") return "";
  const key = `${item.id}:${item.color}:${item.pattern}`;
  let u = thumbCache.get(key);
  if (!u) {
    u = patternCanvas(item.pattern === "print" ? { ...item, pattern: "solid" } : item).toDataURL("image/png");
    thumbCache.set(key, u);
  }
  return u;
}

/** Real-world size (m) of one pattern tile */
export const TILE: Record<Pattern, number> = { solid: 0.3, stripes: 0.14, check: 0.13, denim: 0.22, rib: 0.12, wax: 0.3, print: 0.3 };

export class FabricLibrary {
  private tiles = new Map<string, THREE.CanvasTexture>();
  private prints = new Map<string, THREE.CanvasTexture>();

  tile(item: Item): THREE.CanvasTexture {
    const key = `${item.id}:${item.color}:${item.pattern}`;
    let t = this.tiles.get(key);
    if (!t) {
      const src = patternCanvas(item.pattern === "print" ? { ...item, pattern: "solid" } : item);
      t = new THREE.CanvasTexture(src);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.tiles.set(key, t);
    }
    return t;
  }

  /**
   * Circumference-wrapped texture for a torso piece. The lathe's u=0 seam faces
   * the front, so the photo is drawn split across both edges of the canvas.
   */
  print(item: Item): THREE.CanvasTexture {
    let t = this.prints.get(item.id);
    if (t) return t;
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.fillStyle = item.color;
    x.fillRect(0, 0, 1024, 512);
    noise(x, 1024, 512, 8);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    this.prints.set(item.id, t);
    if (item.photo) {
      const tex = t;
      const img = new Image();
      img.onload = () => {
        const w = 250;
        const h = Math.min((w * img.height) / img.width, 512 * 0.6);
        const y = 512 * 0.22;
        x.drawImage(img, -w / 2, y, w, h);
        x.drawImage(img, 1024 - w / 2, y, w, h);
        tex.needsUpdate = true;
      };
      img.src = item.photo;
    }
    return t;
  }

  dispose() {
    this.tiles.forEach((t) => t.dispose());
    this.prints.forEach((t) => t.dispose());
    this.tiles.clear();
    this.prints.clear();
  }
}

/** Most common colour in a product photo, ignoring its background */
export function dominantColor(img: CanvasImageSource): string {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data;
  const corners = [0, 63, 63 * 64, 64 * 64 - 1].map((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
  const bg = [0, 1, 2].map((k) => corners.reduce((s, p) => s + p[k], 0) / 4);
  const buckets = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (a < 128) continue;
    if (Math.hypot(r - bg[0], g - bg[1], b - bg[2]) < 40) continue;
    if (r > 240 && g > 240 && b > 240) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(key) || [0, 0, 0, 0];
    e[0] += r;
    e[1] += g;
    e[2] += b;
    e[3]++;
    buckets.set(key, e);
  }
  let best: [number, number, number, number] | null = null;
  buckets.forEach((e) => {
    if (!best || e[3] > best[3]) best = e;
  });
  if (!best) return "#d4d4d8";
  const bb: [number, number, number, number] = best;
  return "#" + [0, 1, 2].map((k) => Math.round(bb[k] / bb[3]).toString(16).padStart(2, "0")).join("");
}

export function downscaleToDataURL(img: HTMLImageElement | HTMLCanvasElement, max = 320): string {
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image failed to load"));
    img.src = src;
  });
}

export function fileToImage(file: File): Promise<{ img: HTMLImageElement; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("not-image"));
    const r = new FileReader();
    r.onload = async () => {
      try {
        const dataUrl = String(r.result);
        resolve({ img: await loadImage(dataUrl), dataUrl });
      } catch (e) {
        reject(e);
      }
    };
    r.onerror = () => reject(new Error("read-failed"));
    r.readAsDataURL(file);
  });
}
