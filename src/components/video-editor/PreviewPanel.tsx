"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef } from "react";

import { usePlaybackClock } from "./hooks/use-playback-clock";
import { totalTimelineDuration } from "./lib/layout";
import { formatTimecodePrecise } from "./lib/time";
import { selectActiveClip, useEditorStore } from "./store/editor-store";
import type { MediaClip, AudioClip, TextClip } from "./store/types";

const DRIFT_CORRECTION_THRESHOLD = 0.2;

function MediaVisualLayer({ clip }: { clip: MediaClip }) {
  const asset = useEditorStore((s) => s.assets.find((a) => a.id === clip.assetId));
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playhead = useEditorStore((s) => s.playhead);
  const videoRef = useRef<HTMLVideoElement>(null);

  const liveAssetTime = clip.inPoint + (playhead - clip.start);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (Math.abs(el.currentTime - liveAssetTime) > DRIFT_CORRECTION_THRESHOLD) {
      el.currentTime = Math.max(0, liveAssetTime);
    }
  }, [liveAssetTime]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, clip.volume));
  }, [clip.volume]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isPlaying) el.play().catch(() => {});
    else el.pause();
  }, [isPlaying]);

  if (!asset) return null;

  const style: React.CSSProperties = {
    opacity: clip.opacity,
    transform: `translate(${clip.x}%, ${clip.y}%) scale(${clip.scale})`,
  };

  if (asset.type === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary user-uploaded blob URLs, not optimizable by next/image
    return <img src={asset.url} alt="" className="absolute inset-0 h-full w-full object-contain" style={style} />;
  }

  return (
    <video
      ref={videoRef}
      src={asset.url}
      className="absolute inset-0 h-full w-full object-contain"
      style={style}
      playsInline
      muted={clip.volume === 0}
    />
  );
}

function AudioOnlyLayer({ clip }: { clip: AudioClip }) {
  const asset = useEditorStore((s) => s.assets.find((a) => a.id === clip.assetId));
  const audioRef = useRef<HTMLAudioElement>(null);
  const playhead = useEditorStore((s) => s.playhead);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const liveAssetTime = clip.inPoint + (playhead - clip.start);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (Math.abs(el.currentTime - liveAssetTime) > DRIFT_CORRECTION_THRESHOLD) {
      el.currentTime = Math.max(0, liveAssetTime);
    }
  }, [liveAssetTime]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, clip.volume));
  }, [clip.volume]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) el.play().catch(() => {});
    else el.pause();
  }, [isPlaying]);

  if (!asset) return null;
  return <audio ref={audioRef} src={asset.url} />;
}

function TextOverlayLayer({ clip }: { clip: TextClip }) {
  return (
    <div
      className="pointer-events-none absolute max-w-[90%] text-center leading-tight whitespace-pre-wrap"
      style={{
        left: `${clip.x}%`,
        top: `${clip.y}%`,
        transform: "translate(-50%, -50%)",
        color: clip.color,
        fontSize: `${clip.fontSize}cqw`,
        fontWeight: clip.bold ? 700 : 400,
        textShadow: "0 2px 10px rgba(0,0,0,0.7), 0 0 2px rgba(0,0,0,0.5)",
      }}
    >
      {clip.text}
    </div>
  );
}

export function PreviewPanel() {
  usePlaybackClock();

  const clips = useEditorStore((s) => s.clips);
  const tracks = useEditorStore((s) => s.tracks);
  const playhead = useEditorStore((s) => s.playhead);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);

  const mediaTrack = tracks.find((t) => t.type === "media");
  const audioTrack = tracks.find((t) => t.type === "audio");
  const textTrack = tracks.find((t) => t.type === "text");

  const activeMedia = mediaTrack ? (selectActiveClip(clips, mediaTrack.id, playhead) as MediaClip | undefined) : undefined;
  const activeAudio = audioTrack ? (selectActiveClip(clips, audioTrack.id, playhead) as AudioClip | undefined) : undefined;
  const activeText = textTrack ? (selectActiveClip(clips, textTrack.id, playhead) as TextClip | undefined) : undefined;

  const total = totalTimelineDuration(clips);

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div
          className="relative aspect-video max-h-full w-full max-w-full overflow-hidden rounded-lg bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
          style={{ containerType: "inline-size" }}
        >
          {activeMedia && <MediaVisualLayer key={activeMedia.id} clip={activeMedia} />}
          {activeAudio && <AudioOnlyLayer key={activeAudio.id} clip={activeAudio} />}
          {activeText && <TextOverlayLayer key={activeText.id} clip={activeText} />}
          {!activeMedia && !activeText && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">
              プレビュー
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg bg-zinc-900/80 px-3 py-2">
        <button
          type="button"
          onClick={togglePlay}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-500"
          aria-label={isPlaying ? "一時停止" : "再生"}
        >
          {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
        </button>
        <span className="font-mono text-xs tabular-nums text-zinc-300">
          {formatTimecodePrecise(playhead)} / {formatTimecodePrecise(total)}
        </span>
        <input
          type="range"
          min={0}
          max={total}
          step={0.01}
          value={Math.min(playhead, total)}
          onChange={(e) => setPlayhead(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-violet-500"
        />
      </div>
    </div>
  );
}
