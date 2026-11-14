"use client";

import { UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

import { useEditorStore } from "./store/editor-store";

export function UploadDropzone() {
  const importFiles = useEditorStore((s) => s.importFiles);
  const isImporting = useEditorStore((s) => s.isImporting);
  const importError = useEditorStore((s) => s.importError);
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files.length > 0) void importFiles(e.dataTransfer.files, true);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        className={`flex w-full max-w-xl cursor-pointer flex-col items-center gap-4 rounded-2xl border-2 border-dashed px-10 py-16 text-center transition ${
          isDragOver ? "border-violet-500 bg-violet-500/5" : "border-zinc-700 hover:border-zinc-500"
        }`}
      >
        <UploadCloud size={44} className={isDragOver ? "text-violet-400" : "text-zinc-500"} />
        <div>
          <p className="text-base font-medium text-zinc-100">動画をドラッグ＆ドロップ</p>
          <p className="mt-1 text-sm text-zinc-500">またはクリックしてファイルを選択</p>
        </div>
        {isImporting && <p className="text-xs text-zinc-500">読み込み中…</p>}
        {importError && <p className="text-xs text-red-400">{importError}</p>}
        <input
          ref={inputRef}
          type="file"
          accept="video/*,image/*,audio/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) void importFiles(e.target.files, true);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
