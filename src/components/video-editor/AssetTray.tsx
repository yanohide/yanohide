"use client";

import { Film, Image as ImageIcon, Music, Plus } from "lucide-react";
import { useRef } from "react";

import { formatTimecode } from "./lib/time";
import { useEditorStore } from "./store/editor-store";
import type { AssetType } from "./store/types";

const TYPE_ICON: Record<AssetType, React.ComponentType<{ size?: number; className?: string }>> = {
  video: Film,
  image: ImageIcon,
  audio: Music,
};

export function AssetTray() {
  const assets = useEditorStore((s) => s.assets);
  const importFiles = useEditorStore((s) => s.importFiles);
  const placeAssetOnTimeline = useEditorStore((s) => s.placeAssetOnTimeline);
  const importError = useEditorStore((s) => s.importError);
  const isImporting = useEditorStore((s) => s.isImporting);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex h-full flex-col border-r border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">素材</h2>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          aria-label="素材を追加"
          title="素材を追加"
        >
          <Plus size={15} />
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="video/*,image/*,audio/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void importFiles(e.target.files, false);
            e.target.value = "";
          }}
        />
      </div>

      {importError && (
        <p className="border-b border-zinc-800 px-3 py-2 text-xs text-red-400">{importError}</p>
      )}

      <div className="flex-1 overflow-y-auto p-2">
        {assets.length === 0 && !isImporting && (
          <p className="px-2 py-4 text-xs text-zinc-600">
            右上の + から動画・画像・音楽を追加してください
          </p>
        )}
        {isImporting && <p className="px-2 py-4 text-xs text-zinc-500">読み込み中…</p>}

        <ul id="asset-tray-list" className="flex flex-col gap-1.5">
          {assets.map((asset) => {
            const Icon = TYPE_ICON[asset.type];
            return (
              <li key={asset.id}>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-asset-id", asset.id);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => placeAssetOnTimeline(asset.id)}
                  title="クリックでタイムラインに追加 / ドラッグで配置"
                  className="group flex w-full items-center gap-2 rounded-md border border-transparent p-1.5 text-left transition hover:border-zinc-700 hover:bg-zinc-900"
                >
                  <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-800">
                    {asset.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- local blob/data URL thumbnail
                      <img src={asset.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Icon size={16} className="text-zinc-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-zinc-200">{asset.name}</p>
                    <p className="flex items-center gap-1 text-[10px] text-zinc-500">
                      <Icon size={10} />
                      {asset.type === "image" ? "画像" : formatTimecode(asset.duration)}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
