"use client";

import * as React from "react";
import { Camera, Loader2, ScanFace, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, NativeSelect, Separator, Slider } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { measurements } from "@/lib/strut/avatar";
import { DEFAULT_BODY, HAIR, SKIN } from "@/lib/strut/catalog";
import { fileToImage } from "@/lib/strut/fabric";
import { bodyFromPoints, DEFAULT_POINTS, detectStill, sampleSkin } from "@/lib/strut/scan";
import type { Body, HairStyle, ScanKey, ScanPoints } from "@/lib/strut/types";
import { clamp, cn } from "@/lib/utils";

type Capture = { src: HTMLCanvasElement | HTMLImageElement; w: number; h: number; id: number } | null;

const SLIDERS: { k: keyof Body; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { k: "height", label: "Height", min: 140, max: 210, step: 1, fmt: (v) => `${v} cm` },
  { k: "shoulders", label: "Shoulders", min: 0.8, max: 1.25, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { k: "chest", label: "Chest", min: 0.8, max: 1.3, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { k: "waist", label: "Waist", min: 0.75, max: 1.4, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { k: "hips", label: "Hips", min: 0.8, max: 1.35, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { k: "leg", label: "Legs", min: 0.43, max: 0.53, step: 0.002, fmt: (v) => `${(v * 100).toFixed(1)}%` },
  { k: "arms", label: "Arms", min: 0.9, max: 1.1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
];

const MARKERS: { k: ScanKey; label: string }[] = [
  { k: "head", label: "Head" },
  { k: "shA", label: "Shoulder" },
  { k: "shB", label: "Shoulder" },
  { k: "hipA", label: "Hip" },
  { k: "hipB", label: "Hip" },
  { k: "feet", label: "Feet" },
];

export function BodyPanel({
  body,
  setBody,
  onOpenCamera,
  capture,
  onCapture,
}: {
  body: Body;
  setBody: React.Dispatch<React.SetStateAction<Body>>;
  onOpenCamera: () => void;
  capture: Capture;
  onCapture: (src: HTMLCanvasElement | HTMLImageElement, w: number, h: number) => void;
}) {
  const toast = useToast();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [points, setPoints] = React.useState<ScanPoints | null>(null);
  const [heightCm, setHeightCm] = React.useState(String(body.height));
  const [detecting, setDetecting] = React.useState(false);
  const [hint, setHint] = React.useState("Drag the six points onto your head, shoulders, hips and feet.");

  const runDetect = React.useCallback(
    async (src: HTMLCanvasElement | HTMLImageElement, announce: boolean) => {
      setDetecting(true);
      setHint("Finding your pose…");
      try {
        const p = await detectStill(src);
        if (p) {
          setPoints(p);
          setHint("Points placed automatically. Nudge any that look off, then build.");
        } else setHint("Couldn't find a full body. Drag the six points into place.");
      } catch {
        setHint("Auto-detect couldn't load. Drag the six points onto your head, shoulders, hips and feet.");
        if (announce) toast("Auto-detect unavailable", "Check your connection, or place the points by hand.");
      } finally {
        setDetecting(false);
      }
    },
    [toast],
  );

  React.useEffect(() => {
    if (!capture) return;
    setPoints({ ...DEFAULT_POINTS });
    runDetect(capture.src, false);
  }, [capture, runDetect]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { img } = await fileToImage(f);
      onCapture(img, img.naturalWidth, img.naturalHeight);
    } catch {
      toast("That file isn't an image", "Choose a JPG, PNG or WebP photo.");
    }
  };

  const build = () => {
    if (!capture || !points) return;
    const h = clamp(parseInt(heightCm, 10) || body.height, 120, 220);
    const next = bodyFromPoints(points, capture.w, capture.h, h);
    if (!next) {
      toast("Points need adjusting", "Place the head marker above the feet marker.");
      return;
    }
    const skin = sampleSkin(capture.src, capture.w, capture.h, points);
    setBody((b) => ({ ...b, ...next, ...(skin ? { skin } : {}) }));
    toast("Avatar built from your scan", "Proportions and skin tone are applied. Fine-tune below.");
  };

  const m = measurements(body);
  const set = <K extends keyof Body>(k: K, v: Body[K]) => setBody((b) => ({ ...b, [k]: v }));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Body scan</CardTitle>
          <CardDescription>Stand 2–3 m back with your whole body in frame, arms a little away from your sides. Fitted clothes give the cleanest read.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onOpenCamera}>
              <Camera /> Open camera
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload /> Upload photo
            </Button>
          </div>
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

          {capture && points ? (
            <ScanPreview capture={capture} points={points} setPoints={setPoints} />
          ) : (
            <div className="text-muted-foreground flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-[13px]">
              <ScanFace className="size-7 opacity-60" />
              No scan yet. Open the camera or upload a full-body photo.
            </div>
          )}

          {capture && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground min-w-40 flex-1 text-xs">{hint}</p>
              <Button variant="outline" size="sm" disabled={detecting} onClick={() => runDetect(capture.src, true)}>
                {detecting ? <Loader2 className="animate-spin" /> : <Sparkles />} Auto-detect
              </Button>
            </div>
          )}

          <div className="grid grid-cols-2 items-end gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="height-cm">Your height (cm)</Label>
              <Input id="height-cm" type="number" inputMode="numeric" min={120} max={220} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
            </div>
            <Button variant={capture ? "default" : "secondary"} disabled={!capture} onClick={build}>
              Build my avatar
            </Button>
          </div>

          <dl className="grid grid-cols-4 rounded-lg border max-[420px]:grid-cols-2">
            {[
              ["Height", `${body.height} cm`],
              ["Shoulders", `${m.shoulders} cm`],
              ["Hips", `${m.hips} cm`],
              ["Inseam", `${m.inseam} cm`],
            ].map(([k, v], i) => (
              <div key={k} className={cn("flex min-w-0 flex-col gap-0.5 px-2.5 py-2", i > 0 && "border-l", i === 2 && "max-[420px]:border-l-0", i >= 2 && "max-[420px]:border-t")}>
                <dt className="text-muted-foreground text-[11px]">{k}</dt>
                <dd className="font-mono text-[13px] whitespace-nowrap tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground text-xs">Measurements are estimates from joint positions. Fine-tune them below.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fine-tune</CardTitle>
          <CardDescription>Adjust proportions, skin and hair. The stage updates as you drag.</CardDescription>
        </CardHeader>
        <CardContent>
          {SLIDERS.map((s) => (
            <div key={s.k} className="grid grid-cols-[76px_1fr_52px] items-center gap-3 max-[420px]:grid-cols-[64px_1fr_44px] max-[420px]:gap-2">
              <span className="text-muted-foreground text-[13px]">{s.label}</span>
              <Slider
                aria-label={s.label}
                min={s.min}
                max={s.max}
                step={s.step}
                value={body[s.k] as number}
                onValueChange={(v) => {
                  set(s.k, v as never);
                  if (s.k === "height") setHeightCm(String(v));
                }}
              />
              <output className="text-right font-mono text-xs tabular-nums">{s.fmt(body[s.k] as number)}</output>
            </div>
          ))}
        </CardContent>
        <Separator />
        <CardContent>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Skin tone</span>
            <Swatches colors={SKIN} value={body.skin} onChange={(c) => set("skin", c)} label="Skin tone" custom />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="hair-style">Hair</Label>
              <NativeSelect id="hair-style" value={body.hair} onChange={(e) => set("hair", e.target.value as HairStyle)}>
                <option value="short">Short crop</option>
                <option value="afro">Afro</option>
                <option value="braids">Braids</option>
                <option value="long">Long</option>
                <option value="bun">Bun</option>
                <option value="none">Bald</option>
              </NativeSelect>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <span className="text-[13px] font-medium">Hair colour</span>
              <Swatches colors={HAIR} value={body.hairColor} onChange={(c) => set("hairColor", c)} label="Hair colour" />
            </div>
          </div>
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setBody({ ...DEFAULT_BODY })}>
            Reset to sample body
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

function Swatches({ colors, value, onChange, label, custom }: { colors: string[]; value: string; onChange: (c: string) => void; label: string; custom?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className="aria-checked:border-primary size-[26px] rounded-full border-2 border-transparent shadow-[inset_0_0_0_1px_rgba(255,255,255,.12)] outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]"
          style={{ background: c }}
        />
      ))}
      {custom && (
        <input
          type="color"
          aria-label={`Custom ${label.toLowerCase()}`}
          title="Custom"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="border-input size-7 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
      )}
    </div>
  );
}

function ScanPreview({ capture, points, setPoints }: { capture: NonNullable<Capture>; points: ScanPoints; setPoints: React.Dispatch<React.SetStateAction<ScanPoints | null>> }) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });

  React.useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const bw = el.clientWidth;
      const ar = capture.h / capture.w;
      let w = bw, h = bw * ar;
      if (h > 440) {
        h = 440;
        w = h / ar;
      }
      setSize({ w, h });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [capture]);

  React.useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !size.w) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const x = cv.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { w, h } = size;
    x.drawImage(capture.src, 0, 0, w, h);
    x.fillStyle = "rgba(9,9,11,.35)";
    x.fillRect(0, 0, w, h);
    const P = (k: ScanKey): [number, number] => [points[k][0] * w, points[k][1] * h];
    const line = (a: [number, number], b: [number, number]) => {
      x.beginPath();
      x.moveTo(a[0], a[1]);
      x.lineTo(b[0], b[1]);
      x.stroke();
    };
    const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const sm = mid(P("shA"), P("shB"));
    const hm = mid(P("hipA"), P("hipB"));
    x.strokeStyle = "rgba(250,250,250,.9)";
    x.lineWidth = 2;
    x.setLineDash([5, 4]);
    line(P("head"), sm);
    line(P("shA"), P("shB"));
    line(P("hipA"), P("hipB"));
    line(sm, hm);
    line(hm, P("feet"));
    x.setLineDash([]);
    x.strokeStyle = "rgba(250,250,250,.35)";
    line([0, P("head")[1]], [w, P("head")[1]]);
    line([0, P("feet")[1]], [w, P("feet")[1]]);
  }, [capture, points, size]);

  const startDrag = (k: ScanKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const btn = e.currentTarget;
    btn.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = canvasRef.current!.getBoundingClientRect();
      const p: [number, number] = [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)];
      setPoints((prev) => (prev ? { ...prev, [k]: p } : prev));
    };
    const up = () => {
      btn.removeEventListener("pointermove", move);
      btn.removeEventListener("pointerup", up);
      btn.removeEventListener("pointercancel", up);
    };
    btn.addEventListener("pointermove", move);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
  };
  const nudge = (k: ScanKey) => (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    setPoints((prev) => (prev ? { ...prev, [k]: [clamp(prev[k][0] + d[0], 0, 1), clamp(prev[k][1] + d[1], 0, 1)] } : prev));
  };

  return (
    <div ref={wrapRef} className="relative flex touch-none justify-center overflow-hidden rounded-lg border bg-[#0c0c0e]">
      <div className="relative" style={{ width: size.w, height: size.h }}>
        <canvas ref={canvasRef} className="block" style={{ width: size.w, height: size.h }} />
        {MARKERS.map((mk) => (
          <button
            key={mk.k}
            type="button"
            aria-label={`${mk.label} marker. Drag or use arrow keys.`}
            onPointerDown={startDrag(mk.k)}
            onKeyDown={nudge(mk.k)}
            className="bg-primary border-background focus-visible:ring-ring absolute size-[22px] -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-[3px] shadow-[0_0_0_1px_var(--primary)] outline-none focus-visible:ring-[3px] active:cursor-grabbing"
            style={{ left: points[mk.k][0] * size.w, top: points[mk.k][1] * size.h }}
          >
            <span className="bg-primary text-primary-foreground pointer-events-none absolute top-[-7px] left-4 rounded px-1.5 py-px font-mono text-[10px] font-semibold whitespace-nowrap">{mk.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
