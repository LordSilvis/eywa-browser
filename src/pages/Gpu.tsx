// eywa://gpu (like chrome://gpu): what the graphics card does for chromium, feature by feature, and which card it is.
// eywa chromium only
import { useEffect, useState } from "react";
import { inElectron, invoke } from "@/lib/api";
import { CrToolbar } from "./CrToolbar";

type Gpu = { features: Record<string, string>; devices: { vendorId?: number; deviceId?: number; active?: boolean; driverVendor?: string; driverVersion?: string; vendorString?: string; deviceString?: string }[]; driver: Record<string, unknown>; chromium: string; electron: string };
const NAMES: Record<string, string> = {
  "2d_canvas": "Canvas",
  canvas_oop_rasterization: "Canvas out-of-process rasterization",
  direct_rendering_display_compositor: "Direct rendering display compositor",
  gpu_compositing: "Compositing",
  multiple_raster_threads: "Multiple raster threads",
  opengl: "OpenGL",
  rasterization: "Rasterization",
  raw_draw: "Raw draw",
  skia_graphite: "Skia Graphite",
  video_decode: "Video decode",
  video_encode: "Video encode",
  vulkan: "Vulkan",
  webgl: "WebGL",
  webgl2: "WebGL2",
  webgpu: "WebGPU",
  webnn: "WebNN",
};

export function GpuPage() {
  const [g, setG] = useState<Gpu | null>(null);
  useEffect(() => {
    if (inElectron) invoke<Gpu>("gpu_info").then(setG).catch(() => {});
  }, []);
  const tone = (v: string) => (v.startsWith("enabled") ? "on" : v.includes("software") || v.includes("unavailable_software") ? "soft" : "off");
  return (
    <div className="lib-page cr-gpu relative min-h-screen" style={{ background: "var(--strip)" }}>
      <CrToolbar title="Graphics" />
      <main className="mx-auto max-w-[680px] px-4 pb-16 pt-6">
        {!inElectron && <p className="cr-empty">This page is in Eywa Chromium (the beta).</p>}
        {g && (
          <>
            <h2 className="cr-title-plain">Graphics feature status</h2>
            <div className="card divide-y divide-fg/10">
              {Object.entries(g.features).map(([k, v]) => (
                <div key={k} className="flex items-center gap-4 px-5 py-3 text-[13px]">
                  <span className="flex-1">{NAMES[k] ?? k}</span>
                  <span className={`cr-gpu-state ${tone(v)}`}>{v.replace(/_/g, " ")}</span>
                </div>
              ))}
            </div>
            <h2 className="cr-title-plain">Graphics card</h2>
            <div className="card divide-y divide-fg/10">
              {g.devices.map((d, i) => (
                <div key={i} className="px-5 py-3 text-[13px]">
                  <p className="font-medium">{d.deviceString || d.vendorString || `Device ${d.deviceId ?? i}`}{d.active ? " (active)" : ""}</p>
                  <p className="text-fg/55">{[d.driverVendor, d.driverVersion].filter(Boolean).join(" ") || `vendor ${d.vendorId ?? "?"}`}</p>
                </div>
              ))}
              <div className="px-5 py-3 text-[13px] text-fg/60">Chromium {g.chromium} · Electron {g.electron}</div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
