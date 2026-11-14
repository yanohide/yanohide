"use client";

import { useRef } from "react";

import { useEditorStore } from "./store/editor-store";
import type { Clip } from "./store/types";

const HANDLE_WIDTH = 8;

const KIND_STYLE: Record<string, string> = {
  text: "bg-violet-600/80 border-violet-400",
  video: "bg-sky-600/80 border-sky-400",
  image: "bg-emerald-600/80 border-emerald-400",
  audio: "bg-amber-600/80 border-amber-400",
};

export function TimelineClip({ clip }: { clip: Clip }) {
  const pxPerSecond = useEditorStore((s) => s.pxPerSecond);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectClip = useEditorStore((s) => s.selectClip);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClipLeft = useEditorStore((s) => s.trimClipLeft);
  const trimClipRight = useEditorStore((s) => s.trimClipRight);
  const asset = useEditorStore((s) =>
    clip.kind === "media" || clip.kind === "audio" ? s.assets.find((a) => a.id === clip.assetId) : undefined,
  );

  const dragState = useRef<{ mode: "move" | "left" | "right"; startX: number; startValue: number } | null>(null);

  const colorKey = clip.kind === "text" ? "text" : clip.kind === "audio" ? "audio" : asset?.type === "image" ? "image" : "video";
  const label = clip.kind === "text" ? clip.text : (asset?.name ?? "");
  const isSelected = selectedClipId === clip.id;

  const startDrag = (mode: "move" | "left" | "right", e: React.PointerEvent) => {
    e.stopPropagation();
    selectClip(clip.id);
    const startValue = mode === "right" ? clip.duration : clip.start;
    dragState.current = { mode, startX: e.clientX, startValue };

    const onMove = (ev: PointerEvent) => {
      if (!dragState.current) return;
      const deltaSeconds = (ev.clientX - dragState.current.startX) / pxPerSecond;
      const value = dragState.current.startValue + deltaSeconds;
      if (dragState.current.mode === "move") moveClip(clip.id, value);
      else if (dragState.current.mode === "left") trimClipLeft(clip.id, value);
      else trimClipRight(clip.id, value);
    };
    const onUp = () => {
      dragState.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded-md border text-[11px] text-white select-none ${KIND_STYLE[colorKey]} ${isSelected ? "ring-2 ring-white" : ""}`}
      style={{ left: clip.start * pxPerSecond, width: Math.max(clip.duration * pxPerSecond, 24) }}
      onPointerDown={(e) => startDrag("move", e)}
    >
      <div
        className="absolute top-0 bottom-0 left-0 cursor-ew-resize"
        style={{ width: HANDLE_WIDTH }}
        onPointerDown={(e) => startDrag("left", e)}
      />
      <span className="pointer-events-none truncate px-2.5">{label}</span>
      <div
        className="absolute top-0 right-0 bottom-0 cursor-ew-resize"
        style={{ width: HANDLE_WIDTH }}
        onPointerDown={(e) => startDrag("right", e)}
      />
    </div>
  );
}
