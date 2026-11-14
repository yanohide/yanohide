"use client";

import { useEditorStore } from "./store/editor-store";
import { UploadDropzone } from "./UploadDropzone";
import { Workspace } from "./Workspace";

export function VideoEditorApp() {
  const hasStarted = useEditorStore((s) => s.hasStarted);

  return (
    <div className="fixed inset-0 z-50 h-dvh w-dvw overflow-hidden bg-zinc-950">
      {hasStarted ? <Workspace /> : <UploadDropzone />}
    </div>
  );
}
