"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Minimal modal dialog: backdrop, Escape to close, focus moved in and restored on close. */
export function Dialog({
  open,
  onOpenChange,
  labelledBy,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  labelledBy: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>("[data-autofocus], button, input")?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onOpenChange]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onMouseDown={(e) => e.target === e.currentTarget && onOpenChange(false)}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={cn("bg-background flex max-h-full w-full max-w-lg flex-col gap-4 overflow-auto rounded-xl border p-5 shadow-lg", className)}
      >
        {children}
      </div>
    </div>
  );
}
