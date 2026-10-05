"use client";

import * as React from "react";
import { Camera, Download, Pause, PersonStanding, Play, RotateCcw, ScanFace, Shirt, Footprints } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster, useToast } from "@/components/ui/toast";
import { DEFAULT_BODY, DEFAULT_OUTFIT, EMPTY_OUTFIT, SAMPLE } from "@/lib/strut/catalog";
import { StrutEngine, type EngineStatus } from "@/lib/strut/engine";
import { POSE_ORDER } from "@/lib/strut/motion";
import { load, save } from "@/lib/strut/storage";
import type { ClipInfo } from "@/lib/strut/mocap";
import type { Quality } from "@/lib/strut/post";
import type { Body, Item, Outfit, PoseId, Slot, StageName, ViewName } from "@/lib/strut/types";
import { cn } from "@/lib/utils";
import { BodyPanel } from "./body-panel";
import { MotionPanel } from "./motion-panel";
import { ScanDialog } from "./scan-dialog";
import { WardrobePanel } from "./wardrobe-panel";

export type Tab = "body" | "wardrobe" | "motion";

export interface MotionSettings {
  pace: number;
  sway: number;
  follow: boolean;
  view: ViewName | null;
  stage: StageName;
  quality: Quality | null;
}

export function Studio() {
  return (
    <Toaster>
      <StudioInner />
    </Toaster>
  );
}

function StudioInner() {
  const toast = useToast();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const engineRef = React.useRef<StrutEngine | null>(null);

  const [ready, setReady] = React.useState(false);
  const [tab, setTab] = React.useState<Tab>("wardrobe");
  const [body, setBody] = React.useState<Body>(DEFAULT_BODY);
  const [custom, setCustom] = React.useState<Item[]>([]);
  const [outfit, setOutfit] = React.useState<Outfit>(DEFAULT_OUTFIT);
  const [status, setStatus] = React.useState<EngineStatus>({ mode: "pose", label: "Pose: Contrapposto" });
  const [pose, setPose] = React.useState<PoseId>("contrapposto");
  const [clips, setClips] = React.useState<ClipInfo[]>([]);
  const [motion, setMotion] = React.useState<MotionSettings>({ pace: 1, sway: 1, follow: true, view: "front", stage: "runway", quality: null });
  const [scanOpen, setScanOpen] = React.useState(false);
  const [capture, setCapture] = React.useState<{ src: HTMLCanvasElement | HTMLImageElement; w: number; h: number; id: number } | null>(null);

  const items = React.useMemo(() => [...custom, ...SAMPLE], [custom]);

  /* load saved state after mount (avoids SSR/client mismatch) */
  React.useEffect(() => {
    setBody({ ...DEFAULT_BODY, ...load<Partial<Body>>("body", {}) });
    const c = load<Item[]>("custom", []);
    setCustom(c);
    const o = { ...DEFAULT_OUTFIT, ...load<Partial<Outfit>>("outfit", {}) };
    const ids = new Set([...c, ...SAMPLE].map((i) => i.id));
    (Object.keys(o) as Slot[]).forEach((k) => {
      if (o[k] && !ids.has(o[k]!)) o[k] = null;
    });
    setOutfit(o);
    setTab(load<Tab>("tab", "wardrobe"));
    setReady(true);
  }, []);

  /* engine lifecycle */
  React.useEffect(() => {
    if (!canvasRef.current || !stageRef.current) return;
    let engine: StrutEngine;
    try {
      engine = new StrutEngine(canvasRef.current, stageRef.current);
    } catch {
      toast("3D isn't available", "Your browser couldn't start WebGL. Try Chrome, Edge or Safari with hardware acceleration on.");
      return;
    }
    engine.onStatus = setStatus;
    engine.onClips = setClips;
    setMotion((m) => ({ ...m, quality: engine.quality }));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [toast]);

  /* push state into the engine */
  React.useEffect(() => {
    if (ready) engineRef.current?.setBody(body);
  }, [body, ready]);
  React.useEffect(() => {
    if (!ready) return;
    const byId = new Map(items.map((i) => [i.id, i]));
    const resolved: Partial<Record<Slot, Item | null>> = {};
    (Object.keys(outfit) as Slot[]).forEach((k) => (resolved[k] = outfit[k] ? byId.get(outfit[k]!) ?? null : null));
    engineRef.current?.setOutfit(resolved);
  }, [outfit, items, ready]);
  React.useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setPace(motion.pace);
    e.setSway(motion.sway);
    e.setFollow(motion.follow);
    e.setStage(motion.stage);
    if (motion.quality) e.setQuality(motion.quality);
  }, [motion.pace, motion.sway, motion.follow, motion.stage, motion.quality]);

  /* persist */
  React.useEffect(() => {
    if (ready) save("body", body);
  }, [body, ready]);
  React.useEffect(() => {
    if (ready) save("outfit", outfit);
  }, [outfit, ready]);
  React.useEffect(() => {
    if (ready) save("tab", tab);
  }, [tab, ready]);
  const saveCustom = React.useCallback(
    (next: Item[]) => {
      setCustom(next);
      if (!save("custom", next)) toast("Saved for this session only", "Your browser didn't allow storage, so added pieces clear on reload.");
    },
    [toast],
  );

  /* actions */
  const strutting = status.mode === "strut";
  const toggleStrut = () => engineRef.current?.setMode(strutting ? "pose" : "strut");
  const choosePose = (p: PoseId) => {
    setPose(p);
    engineRef.current?.setPose(p);
  };
  const nextPose = () => {
    const list: PoseId[] = [
      ...clips.filter((c) => c.kind !== "walk").map((c) => `mocap:${c.id}` as PoseId),
      ...POSE_ORDER.filter((p) => p !== "spin"),
    ];
    choosePose(list[(list.indexOf(pose) + 1) % list.length]);
  };
  const setView = (v: ViewName) => {
    setMotion((m) => ({ ...m, view: v }));
    engineRef.current?.setView(v);
  };
  const savePhoto = () => {
    const url = engineRef.current?.snapshot();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `strut-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };
  const openScan = () => {
    setTab("body");
    setScanOpen(true);
  };
  const onCaptured = (src: HTMLCanvasElement | HTMLImageElement, w: number, h: number) => {
    setTab("body");
    setCapture({ src, w, h, id: Date.now() });
  };

  return (
    <div className="flex h-full min-h-0 flex-col max-[900px]:h-auto max-[900px]:min-h-full">
      <header className="flex flex-none items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="bg-primary text-primary-foreground grid size-7 flex-none place-items-center rounded-md" aria-hidden="true">
            <Footprints className="size-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] leading-tight font-semibold tracking-tight">Strut</h1>
            <p className="text-muted-foreground truncate text-xs">Scan yourself, try on clothes, walk the runway</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="max-sm:hidden" onClick={() => setOutfit(EMPTY_OUTFIT)}>
            Clear outfit
          </Button>
          <Button size="sm" onClick={openScan}>
            <ScanFace /> Scan me
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] max-[900px]:grid-cols-1">
        <section ref={stageRef} aria-label="3D fitting stage" className="bg-background relative min-h-0 min-w-0 overflow-hidden max-[900px]:h-[58vh] max-[900px]:min-h-[360px]">
          <canvas ref={canvasRef} className="block size-full touch-none" />
          <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap justify-between gap-2">
            <Badge className="pointer-events-auto">
              <span className={cn("size-1.5 rounded-full", body.scanned ? "bg-success" : "bg-muted-foreground")} />
              {body.scanned ? `Your scan · ${body.height} cm` : "Sample body"}
            </Badge>
            <Badge className="pointer-events-auto">{status.label}</Badge>
          </div>
          <div role="toolbar" aria-label="Quick motion" className="bg-background/80 absolute bottom-4 left-1/2 flex max-w-[calc(100%-24px)] -translate-x-1/2 gap-1 overflow-x-auto rounded-xl border p-1 backdrop-blur">
            <Button variant="ghost" size="sm" aria-pressed={strutting} onClick={toggleStrut}>
              {strutting ? <Pause /> : <Play />}
              {strutting ? "Stop" : "Strut"}
            </Button>
            <Button variant="ghost" size="sm" onClick={nextPose}>
              Next pose
            </Button>
            <Button variant="ghost" size="sm" aria-pressed={!strutting && pose === "spin"} onClick={() => choosePose(pose === "spin" && !strutting ? "relaxed" : "spin")}>
              Spin
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Save photo" title="Save photo" onClick={savePhoto}>
              <Download />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Reset camera" title="Reset camera" onClick={() => setView("front")}>
              <RotateCcw />
            </Button>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col border-l max-[900px]:border-t max-[900px]:border-l-0">
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-h-0 flex-1">
            <div className="flex-none px-4 pt-3">
              <TabsList label="Panels">
                <TabsTrigger value="body">
                  <PersonStanding /> Body
                </TabsTrigger>
                <TabsTrigger value="wardrobe">
                  <Shirt /> Wardrobe
                </TabsTrigger>
                <TabsTrigger value="motion">
                  <Camera /> Motion
                </TabsTrigger>
              </TabsList>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 max-[900px]:overflow-visible">
              <TabsContent value="body">
                <BodyPanel body={body} setBody={setBody} onOpenCamera={() => setScanOpen(true)} capture={capture} onCapture={onCaptured} />
              </TabsContent>
              <TabsContent value="wardrobe">
                <WardrobePanel items={items} custom={custom} saveCustom={saveCustom} outfit={outfit} setOutfit={setOutfit} />
              </TabsContent>
              <TabsContent value="motion">
                <MotionPanel
                  strutting={strutting}
                  onToggleStrut={toggleStrut}
                  pose={pose}
                  onPose={choosePose}
                  clips={clips}
                  motion={motion}
                  setMotion={setMotion}
                  onView={setView}
                />
              </TabsContent>
            </div>
          </Tabs>
        </aside>
      </div>

      <ScanDialog open={scanOpen} onOpenChange={setScanOpen} onCapture={onCaptured} />
    </div>
  );
}
