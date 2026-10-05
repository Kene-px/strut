"use client";

import * as React from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Label, NativeSelect, Segmented, Slider, Switch } from "@/components/ui/primitives";
import { POSE_ORDER, POSES } from "@/lib/strut/motion";
import type { PoseName, StageName, ViewName } from "@/lib/strut/types";
import { cn } from "@/lib/utils";
import type { MotionSettings } from "./studio";

const VIEW_OPTIONS: { value: ViewName; label: string }[] = [
  { value: "front", label: "Front" },
  { value: "three", label: "¾" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
  { value: "low", label: "Low" },
];

export function MotionPanel({
  strutting,
  onToggleStrut,
  pose,
  onPose,
  motion,
  setMotion,
  onView,
}: {
  strutting: boolean;
  onToggleStrut: () => void;
  pose: PoseName;
  onPose: (p: PoseName) => void;
  motion: MotionSettings;
  setMotion: React.Dispatch<React.SetStateAction<MotionSettings>>;
  onView: (v: ViewName) => void;
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Runway</CardTitle>
          <CardDescription>Walks to the end of the runway, hits a pose, turns and heads back.</CardDescription>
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
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            {POSE_ORDER.map((p) => {
              const active = !strutting && pose === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPose(p)}
                  className={cn(
                    "bg-input/30 border-input hover:bg-input/50 flex min-h-14 flex-col items-start gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    active && "border-primary",
                  )}
                >
                  <span className="text-[13px] font-medium">{POSES[p].label}</span>
                  <span className="text-muted-foreground text-[11px]">{POSES[p].desc}</span>
                </button>
              );
            })}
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
