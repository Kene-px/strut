import type { NormalizedLandmark, PoseLandmarker } from "@mediapipe/tasks-vision";
import { clamp } from "@/lib/utils";
import type { Body, ScanPoints } from "./types";

// Keep in sync with the @mediapipe/tasks-vision version in package.json.
const MP_VERSION = "0.10.14";
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

export const DEFAULT_POINTS: ScanPoints = {
  head: [0.5, 0.06],
  shA: [0.39, 0.2],
  shB: [0.61, 0.2],
  hipA: [0.44, 0.5],
  hipB: [0.56, 0.5],
  feet: [0.5, 0.95],
};

let landmarker: PoseLandmarker | null = null;
let loading: Promise<PoseLandmarker> | null = null;
let currentMode: "IMAGE" | "VIDEO" = "VIDEO";

/** Loads the MediaPipe pose model once. Tries the GPU first and falls back to CPU. */
export function getLandmarker(): Promise<PoseLandmarker> {
  if (landmarker) return Promise.resolve(landmarker);
  if (!loading) {
    loading = (async () => {
      const vision = await import("@mediapipe/tasks-vision");
      const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      const make = (delegate: "GPU" | "CPU") =>
        vision.PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      let l: PoseLandmarker;
      try {
        l = await make("GPU");
      } catch {
        l = await make("CPU");
      }
      currentMode = "VIDEO";
      landmarker = l;
      return l;
    })();
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

async function ensureMode(l: PoseLandmarker, mode: "IMAGE" | "VIDEO") {
  if (currentMode !== mode) {
    await l.setOptions({ runningMode: mode });
    currentMode = mode;
  }
}

export async function detectVideoFrame(video: HTMLVideoElement, ts: number): Promise<NormalizedLandmark[] | null> {
  const l = await getLandmarker();
  await ensureMode(l, "VIDEO");
  const r = l.detectForVideo(video, ts);
  return r.landmarks?.[0] ?? null;
}

export async function detectStill(src: HTMLCanvasElement | HTMLImageElement): Promise<ScanPoints | null> {
  const l = await getLandmarker();
  await ensureMode(l, "IMAGE");
  const r = l.detect(src);
  const L = r.landmarks?.[0];
  return L ? landmarksToPoints(L) : null;
}

/** MediaPipe pose indices: 0 nose, 11/12 shoulders, 23/24 hips, 27/28 ankles, 29/30 heels, 31/32 toes */
export function landmarksToPoints(L: NormalizedLandmark[]): ScanPoints {
  const nose = L[0];
  const shY = (L[11].y + L[12].y) / 2;
  const feetY = Math.max(L[27].y, L[28].y, L[29].y, L[30].y, L[31].y, L[32].y);
  return {
    head: [nose.x, clamp(nose.y - (shY - nose.y) * 0.95, 0, 1)],
    shA: [L[11].x, L[11].y],
    shB: [L[12].x, L[12].y],
    hipA: [L[23].x, L[23].y],
    hipB: [L[24].x, L[24].y],
    feet: [(L[29].x + L[30].x) / 2, clamp(feetY + 0.008, 0, 1)],
  };
}

export type FrameCheck = { ok: boolean; message: string };

/** Is a full body in frame, square-on to the camera? */
export function checkFrame(L: NormalizedLandmark[] | null): FrameCheck {
  if (!L) return { ok: false, message: "Step into the frame" };
  const vis = (i: number) => (L[i].visibility ?? 1) > 0.5;
  const inY = (i: number) => L[i].y > 0.01 && L[i].y < 0.99;
  if (!vis(0) || !inY(0)) return { ok: false, message: "Move back so your head is in frame" };
  if (![27, 28].every((i) => vis(i) && inY(i))) return { ok: false, message: "Step back until your feet are in frame" };
  const sw = Math.abs(L[11].x - L[12].x);
  const h = Math.max(L[27].y, L[28].y) - L[0].y;
  if (h < 0.45) return { ok: false, message: "Come a little closer" };
  if (sw / h < 0.12) return { ok: false, message: "Face the camera square-on" };
  return { ok: true, message: "Looking good. Hold still." };
}

/** Body proportions from the six scan points. */
export function bodyFromPoints(pts: ScanPoints, imgW: number, imgH: number, heightCm: number): Partial<Body> | null {
  const p = (k: keyof ScanPoints) => [pts[k][0] * imgW, pts[k][1] * imgH] as const;
  const head = p("head"), feet = p("feet"), sa = p("shA"), sb = p("shB"), ha = p("hipA"), hb = p("hipB");
  const bodyPx = feet[1] - head[1];
  if (bodyPx < 40) return null;
  const shoulder = Math.abs(sa[0] - sb[0]) / bodyPx;
  const hip = Math.abs(ha[0] - hb[0]) / bodyPx;
  const hipY = (ha[1] + hb[1]) / 2;
  const leg = (feet[1] - hipY) / bodyPx;
  const sF = clamp(shoulder / 0.215, 0.8, 1.25);
  const hF = clamp(hip / 0.13, 0.8, 1.35);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    height: clamp(Math.round(heightCm), 120, 220),
    shoulders: r2(sF),
    hips: r2(hF),
    chest: r2(clamp(sF * 0.96 + 0.04, 0.8, 1.3)),
    waist: r2(clamp(((sF + hF) / 2) * 0.98, 0.75, 1.4)),
    leg: Math.round(clamp(leg * 0.94, 0.43, 0.53) * 1000) / 1000,
    scanned: true,
  };
}

/** Median-ish skin tone from the face area between the head and shoulder markers. */
export function sampleSkin(src: CanvasImageSource, w: number, h: number, pts: ScanPoints): string | null {
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(src, 0, 0, w, h);
    const cx = ((pts.shA[0] + pts.shB[0]) / 2) * w;
    const top = pts.head[1] * h;
    const sy = ((pts.shA[1] + pts.shB[1]) / 2) * h;
    const cy = top + (sy - top) * 0.5;
    const r = Math.max(3, (sy - top) * 0.1);
    const d = x.getImageData(Math.round(cx - r), Math.round(cy - r), Math.round(r * 2), Math.round(r * 2)).data;
    const px: [number, number, number, number][] = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2], d[i] + d[i + 1] + d[i + 2]]);
    px.sort((a, b) => a[3] - b[3]);
    const mid = px.slice(Math.floor(px.length * 0.3), Math.floor(px.length * 0.8));
    if (!mid.length) return null;
    const avg = [0, 1, 2].map((k) => Math.round(mid.reduce((s, q) => s + q[k], 0) / mid.length));
    return "#" + avg.map((v) => v.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}
