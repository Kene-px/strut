"use client";

import * as React from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Label, NativeSelect, Segmented, Slider, Switch } from "@/components/ui/primitives";
import { POSE_ORDER, POSES } from "@/lib/strut/motion";
import type { ClipInfo } from "@/lib/strut/mocap";
import type { Quality } from "@/lib/strut/post";
import type { PoseId, StageName, ViewName } from "@/lib/strut/types";
import { cn } from "@/lib/utils";
import type { MotionSettings } from "./studio";

const VIEW_OPTIONS: { value: ViewName; label: string }[] = [
  { value: "front", label: "Front" },
  { value: "three", label: "¾" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
  { value: "low", label: "Low" },
];

function PoseButton({ active, label, desc, onClick }: { active: boolean; label: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "bg-input/30 border-input hover:bg-input/50 flex min-h-14 min-w-0 flex-col items-start gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        active && "border-primary",
      )}
    >
      <span className="w-full truncate text-[13px] font-medium">{label}</span>
      <span className="text-muted-foreground w-full truncate text-[11px]">{desc}</span>
    </button>
  );
}

export function MotionPanel({
  strutting,
  onToggleStrut,
  pose,
  onPose,
  motion,
  setMotion,
  onView,
  clips,
}: {
  strutting: boolean;
  onToggleStrut: () => void;
  pose: PoseId;
  onPose: (p: PoseId) => void;
  clips: ClipInfo[];
  motion: MotionSettings;
  setMotion: React.Dispatch<React.SetStateAction<MotionSettings>>;
  onView: (v: ViewName) => void;
}) {
  const mocapClips = clips.filter((c) => c.kind !== "walk");
  const hasWalk = clips.some((c) => c.kind === "walk");
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Runway</CardTitle>
          <CardDescription>
            Walks to the end of the runway, hits a pose, turns and heads back.{" "}
            {hasWalk ? "Using your motion-capture walk." : "Using the built-in walk."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant={strutting ? "secondary" : "default"} onClick={onToggleStrut}>
            {strutting ? <Pause /> : <Play />}
            {strutting ? "Stop strut" : "Start strut"}
          </Button>
          <div className="grid grid-cols-[76px_1fr_52px] items-center gap-3">
            <span className="text-muted-foreground text-[13px]">Pace</span>
            <Slider aria-label="Pace" min={0.6} max={1.6} step={0.05} value={motion.pace} onValueChange={(v) => setMotion((m) => ({ ...m, pace: v }))} />
            <output className="text-right font-mono text-xs tabular-nums">{motion.pace.toFixed(2)}×</output>
          </div>
          <div className="grid grid-cols-[76px_1fr_52px] items-center gap-3">
            <span className="text-muted-foreground text-[13px]">Attitude</span>
            <Slider aria-label="Hip sway" min={0} max={1.6} step={0.05} value={motion.sway} onValueChange={(v) => setMotion((m) => ({ ...m, sway: v }))} />
            <output className="text-right font-mono text-xs tabular-nums">{Math.round(motion.sway * 100)}%</output>
          </div>
          <Switch id="follow" label="Camera follows" checked={motion.follow} onCheckedChange={(v) => setMotion((m) => ({ ...m, follow: v }))} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Poses</CardTitle>
          <CardDescription>
            {mocapClips.length
              ? "Motion-capture clips play real recorded movement. Built-in poses are hand-made."
              : "Built-in poses. Add Mixamo clips to unlock real motion capture."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mocapClips.length > 0 && (
            <>
              <span className="text-muted-foreground text-xs font-medium">Motion capture</span>
              <div className="grid grid-cols-2 gap-2">
                {mocapClips.map((c) => (
                  <PoseButton key={c.id} active={!strutting && pose === `mocap:${c.id}`} label={c.label} desc={c.desc ?? (c.kind === "idle" ? "Idle loop" : "Pose")} onClick={() => onPose(`mocap:${c.id}`)} />
                ))}
              </div>
              <span className="text-muted-foreground text-xs font-medium">Built-in</span>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
            {POSE_ORDER.map((p) => (
              <PoseButton key={p} active={!strutting && pose === p} label={POSES[p].label} desc={POSES[p].desc} onClick={() => onPose(p)} />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Camera</CardTitle>
        </CardHeader>
        <CardContent>
          <Segmented label="Camera angle" value={motion.view} onChange={onView} options={VIEW_OPTIONS} />
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Render quality</span>
            <Segmented<Quality>
              label="Render quality"
              value={motion.quality}
              onChange={(q) => setMotion((m) => ({ ...m, quality: q }))}
              options={[
                { value: "photo", label: "Photo" },
                { value: "balanced", label: "Balanced" },
              ]}
            />
            <p className="text-muted-foreground text-xs">Photo adds soft shadowing and depth of field. Balanced runs smoother on phones.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="stage">Stage</Label>
            <NativeSelect id="stage" value={motion.stage} onChange={(e) => setMotion((m) => ({ ...m, stage: e.target.value as StageName }))}>
              <option value="runway">Runway, spotlit</option>
              <option value="studio">Studio, soft light</option>
              <option value="golden">Golden hour</option>
            </NativeSelect>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
