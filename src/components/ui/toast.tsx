"use client";

import * as React from "react";

interface Toast {
  id: number;
  title: string;
  description?: string;
}
type ToastFn = (title: string, description?: string) => void;
const Ctx = React.createContext<ToastFn>(() => {});
export const useToast = () => React.useContext(Ctx);

/** Sonner-style toasts in the bottom-right corner */
export function Toaster({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const toast = React.useCallback<ToastFn>((title, description) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, title, description }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-[60] flex max-w-[calc(100%-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="bg-popover animate-toast-in w-[340px] max-w-full rounded-lg border px-4 py-3 text-[13px] shadow-lg">
            <p className="font-medium">{t.title}</p>
            {t.description && <p className="text-muted-foreground">{t.description}</p>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
