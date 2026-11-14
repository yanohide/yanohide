"use client";

import { Type, ZoomIn, ZoomOut } from "lucide-react";
import { useRef } from "react";

import { TimelineClip } from "./TimelineClip";
import { totalTimelineDuration } from "./lib/layout";
import { formatTimecode } from "./lib/time";
import { useEditorStore } from "./store/editor-store";

const LABEL_WIDTH = 96;
const ROW_HEIGHT = 56;

function TimeRuler({ widthPx, pxPerSecond }: { widthPx: number; pxPerSecond: number }) {
  const tickEverySeconds = pxPerSecond < 40 ? 5 : pxPerSecond < 100 ? 2 : 1;
  const totalSeconds = widthPx / pxPerSecond;
  const ticks = Array.from({ length: Math.ceil(totalSeconds / tickEverySeconds) + 1 }, (_, i) => i * tickEverySeconds);

  return (
    <div className="relative h-6 border-b border-zinc-800" style={{ width: widthPx }}>
      {ticks.map((t) => (
        <div key={t} className="absolute top-0 bottom-0 border-l border-zinc-800" style={{ left: t * pxPerSecond }}>
          <span className="ml-1 text-[10px] text-zinc-500">{formatTimecode(t)}</span>
        </div>
      ))}
    </div>
  );
}

export function Timeline() {
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const pxPerSecond = useEditorStore((s) => s.pxPerSecond);
  const setZoom = useEditorStore((s) => s.setZoom);
  const playhead = useEditorStore((s) => s.playhead);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const placeAssetOnTimeline = useEditorStore((s) => s.placeAssetOnTimeline);
  const addTextClip = useEditorStore((s) => s.addTextClip);
  const selectClip = useEditorStore((s) => s.selectClip);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const total = totalTimelineDuration(clips);
  const contentWidth = Math.max(total * pxPerSecond + 200, 600);

  const xToTime = (clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, (clientX - rect.left) / pxPerSecond);
  };

  const scrubFrom = (e: React.PointerEvent) => {
    setPlayhead(xToTime(e.clientX));
    const onMove = (ev: PointerEvent) => setPlayhead(xToTime(ev.clientX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="flex h-full flex-col bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5">
        <button
          type="button"
          onClick={() => addTextClip()}
          className="flex items-center gap-1.5 rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-zinc-800"
        >
          <Type size={13} />
          テキストを追加
        </button>
        <div className="flex items-center gap-1 text-zinc-400">
          <button type="button" onClick={() => setZoom(pxPerSecond / 1.3)} className="rounded p-1 hover:bg-zinc-800" aria-label="縮小">
            <ZoomOut size={14} />
          </button>
          <button type="button" onClick={() => setZoom(pxPerSecond * 1.3)} className="rounded p-1 hover:bg-zinc-800" aria-label="拡大">
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-auto">
        <div className="flex" style={{ width: LABEL_WIDTH + contentWidth }}>
          <div className="sticky left-0 z-10 shrink-0 bg-zinc-950" style={{ width: LABEL_WIDTH }}>
            <div className="h-6 border-b border-zinc-800" />
            {tracks.map((track) => (
              <div
                key={track.id}
                className="flex items-center border-b border-zinc-800 px-2 text-[11px] text-zinc-400"
                style={{ height: ROW_HEIGHT }}
              >
                {track.name}
              </div>
            ))}
          </div>

          <div ref={contentRef} className="relative" style={{ width: contentWidth }}>
            <div onPointerDown={scrubFrom} className="cursor-pointer">
              <TimeRuler widthPx={contentWidth} pxPerSecond={pxPerSecond} />
            </div>

            {tracks.map((track) => (
              <div
                key={track.id}
                data-track-type={track.type}
                className="relative border-b border-zinc-800"
                style={{ height: ROW_HEIGHT }}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) selectClip(null);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const assetId = e.dataTransfer.getData("application/x-asset-id");
                  if (!assetId) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const time = Math.max(0, (e.clientX - rect.left) / pxPerSecond);
                  placeAssetOnTimeline(assetId, time);
                }}
              >
                {clips
                  .filter((c) => c.trackId === track.id)
                  .map((clip) => (
                    <TimelineClip key={clip.id} clip={clip} />
                  ))}
              </div>
            ))}

            <div
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-red-500"
              style={{ left: playhead * pxPerSecond }}
            >
              <div className="absolute -top-0.5 -left-1.5 h-2.5 w-3.5 rounded-sm bg-red-500" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
