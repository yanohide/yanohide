"use client";

import { Trash2 } from "lucide-react";

import { formatTimecodePrecise } from "./lib/time";
import { useEditorStore } from "./store/editor-store";
import type { Clip } from "./store/types";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-zinc-400">
      <span>{label}</span>
      {children}
    </label>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display?: string;
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-violet-500"
        />
        <span className="w-10 shrink-0 text-right font-mono text-[11px] text-zinc-300">
          {display ?? value.toFixed(2)}
        </span>
      </div>
    </Field>
  );
}

function TextClipFields({ clip }: { clip: Extract<Clip, { kind: "text" }> }) {
  const updateClip = useEditorStore((s) => s.updateClip);
  return (
    <>
      <Field label="テキスト">
        <textarea
          value={clip.text}
          onChange={(e) => updateClip(clip.id, { text: e.target.value })}
          rows={3}
          className="resize-none rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-white outline-none focus:border-violet-500"
        />
      </Field>
      <div className="flex items-end gap-3">
        <Field label="色">
          <input
            type="color"
            value={clip.color}
            onChange={(e) => updateClip(clip.id, { color: e.target.value })}
            className="h-8 w-14 cursor-pointer rounded border border-zinc-700 bg-zinc-900"
          />
        </Field>
        <label className="flex items-center gap-1.5 pb-1.5 text-xs text-zinc-400">
          <input
            type="checkbox"
            checked={clip.bold}
            onChange={(e) => updateClip(clip.id, { bold: e.target.checked })}
            className="accent-violet-500"
          />
          太字
        </label>
      </div>
      <SliderField
        label="文字サイズ"
        value={clip.fontSize}
        min={2}
        max={16}
        step={0.5}
        onChange={(v) => updateClip(clip.id, { fontSize: v })}
      />
      <SliderField label="横位置" value={clip.x} min={0} max={100} step={1} onChange={(v) => updateClip(clip.id, { x: v })} display={`${clip.x}%`} />
      <SliderField label="縦位置" value={clip.y} min={0} max={100} step={1} onChange={(v) => updateClip(clip.id, { y: v })} display={`${clip.y}%`} />
    </>
  );
}

function MediaClipFields({ clip }: { clip: Extract<Clip, { kind: "media" }> }) {
  const updateClip = useEditorStore((s) => s.updateClip);
  const asset = useEditorStore((s) => s.assets.find((a) => a.id === clip.assetId));

  return (
    <>
      {asset?.type === "video" && (
        <SliderField
          label="音量"
          value={clip.volume}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => updateClip(clip.id, { volume: v })}
          display={`${Math.round(clip.volume * 100)}%`}
        />
      )}
      <SliderField
        label="不透明度"
        value={clip.opacity}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => updateClip(clip.id, { opacity: v })}
        display={`${Math.round(clip.opacity * 100)}%`}
      />
      <SliderField label="拡大率" value={clip.scale} min={0.2} max={3} step={0.05} onChange={(v) => updateClip(clip.id, { scale: v })} display={`${clip.scale.toFixed(2)}x`} />
      <SliderField label="横位置" value={clip.x} min={-50} max={50} step={1} onChange={(v) => updateClip(clip.id, { x: v })} display={`${clip.x}%`} />
      <SliderField label="縦位置" value={clip.y} min={-50} max={50} step={1} onChange={(v) => updateClip(clip.id, { y: v })} display={`${clip.y}%`} />
    </>
  );
}

function AudioClipFields({ clip }: { clip: Extract<Clip, { kind: "audio" }> }) {
  const updateClip = useEditorStore((s) => s.updateClip);
  return (
    <SliderField
      label="音量"
      value={clip.volume}
      min={0}
      max={1}
      step={0.01}
      onChange={(v) => updateClip(clip.id, { volume: v })}
      display={`${Math.round(clip.volume * 100)}%`}
    />
  );
}

export function Inspector() {
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const clip = useEditorStore((s) => s.clips.find((c) => c.id === s.selectedClipId));
  const asset = useEditorStore((s) => s.assets.find((a) => a.id === (clip && "assetId" in clip ? clip.assetId : undefined)));
  const removeClip = useEditorStore((s) => s.removeClip);

  if (!selectedClipId || !clip) {
    return (
      <div className="flex h-full flex-col border-l border-zinc-800 bg-zinc-950">
        <div className="border-b border-zinc-800 px-3 py-2.5">
          <h2 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">インスペクター</h2>
        </div>
        <p className="px-3 py-4 text-xs text-zinc-600">クリップを選択すると詳細設定を編集できます</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col border-l border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">
          {asset ? asset.name : "テキスト"}
        </h2>
        <button
          type="button"
          onClick={() => removeClip(clip.id)}
          className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition hover:bg-red-950 hover:text-red-400"
          aria-label="クリップを削除"
          title="クリップを削除"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
        <div className="flex justify-between text-[11px] text-zinc-500">
          <span>開始 {formatTimecodePrecise(clip.start)}</span>
          <span>長さ {formatTimecodePrecise(clip.duration)}</span>
        </div>

        {clip.kind === "text" && <TextClipFields clip={clip} />}
        {clip.kind === "media" && <MediaClipFields clip={clip} />}
        {clip.kind === "audio" && <AudioClipFields clip={clip} />}
      </div>
    </div>
  );
}
