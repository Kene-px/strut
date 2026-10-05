"use client";

import * as React from "react";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { CircleAlert, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { checkFrame, detectVideoFrame, getLandmarker, type FrameCheck } from "@/lib/strut/scan";
import { cn } from "@/lib/utils";

// Pose skeleton edges (MediaPipe indices)
const EDGES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12],
];

export function ScanDialog({
  open,
  onOpenChange,
  onCapture,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCapture: (src: HTMLCanvasElement, w: number, h: number) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const overlayRef = React.useRef<HTMLCanvasElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [live, setLive] = React.useState(false);
  const [model, setModel] = React.useState<"loading" | "ready" | "failed">("loading");
  const [check, setCheck] = React.useState<FrameCheck>({ ok: false, message: "Starting camera…" });
  const [count, setCount] = React.useState<number | null>(null);
  const [auto, setAuto] = React.useState(true);
  const okSince = React.useRef<number | null>(null);
  const countRef = React.useRef<number | null>(null);
  countRef.current = count;

  const stop = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
    setCount(null);
    okSince.current = null;
  }, []);

  /* start camera when opened */
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setCheck({ ok: false, message: "Starting camera…" });
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { name: "NotSupportedError" });
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        const v = videoRef.current!;
        v.srcObject = s;
        await v.play().catch(() => {});
        setLive(true);
      } catch (e) {
        const name = (e as Error).name;
        setError(
          name === "NotAllowedError"
            ? "Camera permission was declined. Allow camera access for this site in your browser settings, or upload a photo instead."
            : name === "NotFoundError"
              ? "No camera was found on this device. Upload a full-body photo instead."
              : "This browser can't open the camera here. Make sure the site is served over HTTPS, or upload a photo instead.",
        );
      }
    })();
    getLandmarker()
      .then(() => !cancelled && setModel("ready"))
      .catch(() => !cancelled && setModel("failed"));
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, stop]);

  const shoot = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const cv = document.createElement("canvas");
    cv.width = v.videoWidth || 960;
    cv.height = v.videoHeight || 1280;
    const x = cv.getContext("2d")!;
    x.translate(cv.width, 0);
    x.scale(-1, 1); // mirror, so it matches what the person saw
    x.drawImage(v, 0, 0, cv.width, cv.height);
    stop();
    onOpenChange(false);
    onCapture(cv, cv.width, cv.height);
  }, [onCapture, onOpenChange, stop]);

  const startCountdown = React.useCallback(() => {
    if (countRef.current !== null) return;
    setCount(3);
  }, []);

  React.useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      shoot();
      return;
    }
    const t = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [count, shoot]);

  /* live pose tracking */
  React.useEffect(() => {
    if (!live || model !== "ready") return;
    let raf = 0;
    let busy = false;
    let lastTs = -1;
    const loop = async () => {
      raf = requestAnimationFrame(loop);
      const v = videoRef.current, cv = overlayRef.current;
      if (!v || !cv || busy || v.readyState < 2) return;
      const ts = performance.now();
      if (ts <= lastTs) return;
      lastTs = ts;
      busy = true;
      let L: NormalizedLandmark[] | null = null;
      try {
        L = await detectVideoFrame(v, ts);
      } catch {
        /* skip frame */
      }
      busy = false;
      draw(cv, v, L);
      const c = checkFrame(L);
      setCheck((prev) => (prev.ok === c.ok && prev.message === c.message ? prev : c));
      if (c.ok) {
        okSince.current ??= ts;
        if (auto && ts - okSince.current > 1200) startCountdown();
      } else {
        okSince.current = null;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [live, model, auto, startCountdown]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} labelledBy="scan-title">
      <div>
        <h2 id="scan-title" className="text-[17px] font-semibold tracking-tight">
          Scan with camera
        </h2>
        <p className="text-muted-foreground mt-1 text-[13px]">Prop your phone or laptop up, step back until your whole body is in frame, and face the camera.</p>
      </div>

      {error ? (
        <div className="flex gap-2.5 rounded-lg border px-3.5 py-3 text-[13px]">
          <CircleAlert className="mt-0.5 size-4 flex-none" />
          <div>
            <p className="font-medium">Camera isn&apos;t available</p>
            <p className="text-muted-foreground">{error}</p>
          </div>
        </div>
      ) : (
        <div className="relative mx-auto aspect-[3/4] max-h-[60vh] w-full max-w-full overflow-hidden rounded-lg bg-black">
          <video ref={videoRef} playsInline muted autoPlay className="size-full -scale-x-100 object-cover" />
          <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 size-full -scale-x-100 object-cover" />
          <div className="absolute inset-x-3 top-3 flex justify-center">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium backdrop-blur",
                check.ok ? "border-success/40 bg-success/15 text-foreground" : "bg-background/70",
              )}
            >
              {model === "loading" && live && <Loader2 className="size-3 animate-spin" />}
              {model === "failed" ? "Live tracking unavailable. Line yourself up and capture." : model === "loading" && live ? "Loading body tracking…" : check.message}
            </span>
          </div>
          {count !== null && count > 0 && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-8xl font-bold text-white tabular-nums [text-shadow:0_4px_30px_rgba(0,0,0,.6)]">{count}</div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {!error && model === "ready" ? (
          <label className="text-muted-foreground flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-primary size-4" />
            Capture automatically when I&apos;m in frame
          </label>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {error ? "Close" : "Cancel"}
          </Button>
          {!error && (
            <Button disabled={!live || count !== null} onClick={startCountdown}>
              Capture in 3 s
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function draw(cv: HTMLCanvasElement, v: HTMLVideoElement, L: NormalizedLandmark[] | null) {
  const w = cv.clientWidth, h = cv.clientHeight;
  const dpr = Math.min(window.devicePixelRatio, 2);
  if (cv.width !== Math.round(w * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const x = cv.getContext("2d")!;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, w, h);
  if (!L) return;
  // map normalised video coords into the object-fit: cover box
  const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
  const s = Math.max(w / vw, h / vh);
  const ox = (w - vw * s) / 2, oy = (h - vh * s) / 2;
  const P = (i: number) => [ox + L[i].x * vw * s, oy + L[i].y * vh * s] as const;
  x.strokeStyle = "rgba(250,250,250,.85)";
  x.lineWidth = 3;
  x.lineCap = "round";
  for (const [a, b] of EDGES) {
    if ((L[a].visibility ?? 1) < 0.4 || (L[b].visibility ?? 1) < 0.4) continue;
    const pa = P(a), pb = P(b);
    x.beginPath();
    x.moveTo(pa[0], pa[1]);
    x.lineTo(pb[0], pb[1]);
    x.stroke();
  }
  x.fillStyle = "#fafafa";
  for (const i of [0, 11, 12, 23, 24, 27, 28]) {
    const p = P(i);
    x.beginPath();
    x.arc(p[0], p[1], 4, 0, Math.PI * 2);
    x.fill();
  }
}
