"use client";

import { AssetTray } from "./AssetTray";
import { Inspector } from "./Inspector";
import { PreviewPanel } from "./PreviewPanel";
import { Timeline } from "./Timeline";

export function Workspace() {
  return (
    <div
      className="grid h-full w-full bg-zinc-950 text-zinc-100"
      style={{
        gridTemplateColumns: "220px 1fr 280px",
        gridTemplateRows: "1fr 260px",
      }}
    >
      <div className="row-span-1">
        <AssetTray />
      </div>
      <div className="min-w-0">
        <PreviewPanel />
      </div>
      <div className="row-span-1">
        <Inspector />
      </div>
      <div className="col-span-3 border-t border-zinc-800">
        <Timeline />
      </div>
    </div>
  );
}
