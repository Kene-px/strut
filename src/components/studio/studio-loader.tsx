"use client";

import dynamic from "next/dynamic";

/**
 * The studio draws with canvas and WebGL, which only exist in the browser,
 * so it is rendered on the client only.
 */
const Studio = dynamic(() => import("./studio").then((m) => m.Studio), {
  ssr: false,
  loading: () => (
    <div className="text-muted-foreground grid h-full place-items-center text-sm" role="status">
      Loading Strut…
    </div>
  ),
});

export function StudioLoader() {
  return <Studio />;
}
