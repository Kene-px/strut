"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/* Card */
export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card" className={cn("bg-card text-card-foreground flex flex-col gap-4 rounded-xl border py-4 shadow-sm", className)} {...props} />;
}
export function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex flex-col gap-1 px-4", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 data-slot="card-title" className={cn("text-[15px] leading-none font-semibold tracking-tight", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-muted-foreground text-[13px] text-pretty", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("flex flex-col gap-3 px-4", className)} {...props} />;
}

/* Badge */
export function Badge({ className, variant = "outline", ...props }: React.ComponentProps<"span"> & { variant?: "outline" | "secondary" | "default" }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&>svg]:size-3",
        variant === "outline" && "bg-background/70 backdrop-blur",
        variant === "secondary" && "bg-secondary border-transparent",
        variant === "default" && "bg-primary text-primary-foreground border-transparent",
        className,
      )}
      {...props}
    />
  );
}

/* Input */
export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "border-input bg-input/30 placeholder:text-muted-foreground h-9 w-full min-w-0 rounded-md border px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow]",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/* Label */
export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label data-slot="label" className={cn("text-[13px] leading-none font-medium select-none", className)} {...props} />;
}

/* Native select styled like shadcn's Select trigger */
export function NativeSelect({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <select
        data-slot="select"
        className="border-input bg-input/30 h-9 w-full appearance-none rounded-md border pr-8 pl-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] [&>option]:bg-popover"
        {...props}
      >
        {children}
      </select>
      <svg className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

/* Slider (native range) */
export function Slider({
  value,
  min,
  max,
  step,
  onValueChange,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & { value: number; min: number; max: number; step: number; onValueChange: (v: number) => void }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className={cn("range", className)}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ "--p": `${pct}%` } as React.CSSProperties}
      onChange={(e) => onValueChange(parseFloat(e.target.value))}
      {...props}
    />
  );
}

/* Switch */
export function Switch({ checked, onCheckedChange, id, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; id: string; label: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-[13px] font-medium">{label}</span>
      <span className="relative inline-flex">
        <input id={id} type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} />
        <span className="bg-input peer-checked:bg-primary peer-focus-visible:ring-ring/50 h-5 w-9 rounded-full transition-colors peer-focus-visible:ring-[3px]" />
        <span className="bg-background pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

/* Separator */
export function Separator({ className }: { className?: string }) {
  return <div role="separator" className={cn("bg-border h-px w-full shrink-0", className)} />;
}

/* Segmented control, like shadcn ToggleGroup */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  className?: string;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("bg-muted grid gap-1 rounded-lg p-1", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground h-7 rounded-md text-xs font-medium transition-colors aria-pressed:shadow-sm outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
