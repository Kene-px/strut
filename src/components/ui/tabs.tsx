"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface TabsCtx {
  value: string;
  setValue: (v: string) => void;
  id: string;
}
const Ctx = React.createContext<TabsCtx | null>(null);
const useTabs = () => {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("Tabs components must be inside <Tabs>");
  return c;
};

export function Tabs({ value, onValueChange, className, children }: { value: string; onValueChange: (v: string) => void; className?: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <Ctx.Provider value={{ value, setValue: onValueChange, id }}>
      <div className={cn("flex flex-col", className)}>{children}</div>
    </Ctx.Provider>
  );
}

export function TabsList({ className, children, label }: { className?: string; children: React.ReactNode; label: string }) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const i = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    next.click();
    next.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cn("bg-muted text-muted-foreground grid h-9 grid-flow-col auto-cols-fr items-center rounded-lg p-[3px]", className)}>
      {children}
    </div>
  );
}

export function TabsTrigger({ value, className, children }: { value: string; className?: string; children: React.ReactNode }) {
  const t = useTabs();
  const selected = t.value === value;
  return (
    <button
      type="button"
      role="tab"
      id={`${t.id}-t-${value}`}
      aria-controls={`${t.id}-p-${value}`}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={() => t.setValue(value)}
      className={cn(
        "inline-flex h-full items-center justify-center gap-1.5 rounded-md px-2 text-[13px] font-medium whitespace-nowrap transition-[color,box-shadow] outline-none [&_svg]:size-3.5",
        "hover:text-foreground focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        selected && "bg-input/30 border-input text-foreground border shadow-sm",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, className, children }: { value: string; className?: string; children: React.ReactNode }) {
  const t = useTabs();
  if (t.value !== value) return null;
  return (
    <div role="tabpanel" id={`${t.id}-p-${value}`} aria-labelledby={`${t.id}-t-${value}`} className={cn("flex flex-col gap-4 outline-none", className)}>
      {children}
    </div>
  );
}
