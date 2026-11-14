import { create } from "zustand";

import { findAppendPoint, resolveClipStart, totalTimelineDuration } from "../lib/layout";
import { probeMediaFile } from "../lib/media-probe";
import {
  Clip,
  IMAGE_MAX_DURATION,
  MAX_TEXT_DURATION,
  MediaAsset,
  MIN_CLIP_DURATION,
  Track,
} from "./types";

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

const DEFAULT_TRACKS: Track[] = [
  { id: "track-text", type: "text", name: "Text" },
  { id: "track-media", type: "media", name: "Video / Image" },
  { id: "track-audio", type: "audio", name: "Audio" },
];

const DEFAULT_IMAGE_CLIP_DURATION = 5;
const DEFAULT_TEXT_CLIP_DURATION = 3;

interface EditorState {
  hasStarted: boolean;
  assets: MediaAsset[];
  tracks: Track[];
  clips: Clip[];
  selectedClipId: string | null;
  playhead: number;
  isPlaying: boolean;
  pxPerSecond: number;
  isImporting: boolean;
  importError: string | null;

  /** Probes files, registers them as assets, and auto-places the first one (so drop -> workspace always shows something). */
  importFiles: (files: FileList | File[], autoPlaceFirst: boolean) => Promise<void>;
  placeAssetOnTimeline: (assetId: string, atStart?: number) => void;
  addTextClip: (atStart?: number) => void;
  moveClip: (clipId: string, desiredStart: number) => void;
  trimClipLeft: (clipId: string, desiredStart: number) => void;
  trimClipRight: (clipId: string, desiredDuration: number) => void;
  removeClip: (clipId: string) => void;
  selectClip: (clipId: string | null) => void;
  updateClip: (clipId: string, patch: Partial<Clip>) => void;
  setPlayhead: (time: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setZoom: (pxPerSecond: number) => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  hasStarted: false,
  assets: [],
  tracks: DEFAULT_TRACKS,
  clips: [],
  selectedClipId: null,
  playhead: 0,
  isPlaying: false,
  pxPerSecond: 80,
  isImporting: false,
  importError: null,

  importFiles: async (fileList, autoPlaceFirst) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    set({ isImporting: true, importError: null });

    const created: MediaAsset[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const probed = await probeMediaFile(file);
        created.push({
          id: makeId("asset"),
          type: probed.type,
          name: probed.name,
          url: probed.url,
          duration: probed.type === "image" ? IMAGE_MAX_DURATION : probed.duration,
          width: probed.width,
          height: probed.height,
          thumbnailUrl: probed.thumbnailUrl,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    set((state) => ({
      assets: [...state.assets, ...created],
      hasStarted: state.hasStarted || created.length > 0,
      isImporting: false,
      importError: errors.length > 0 ? errors.join(" / ") : null,
    }));

    if (autoPlaceFirst && created.length > 0) {
      get().placeAssetOnTimeline(created[0].id);
    }
  },

  placeAssetOnTimeline: (assetId, atStart) => {
    const { assets, tracks, clips } = get();
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;

    const trackType = asset.type === "audio" ? "audio" : "media";
    const track = tracks.find((t) => t.type === trackType);
    if (!track) return;

    const duration = asset.type === "image" ? DEFAULT_IMAGE_CLIP_DURATION : asset.duration;
    const desiredStart = atStart ?? findAppendPoint(clips, track.id);
    const start = resolveClipStart(clips, track.id, "", desiredStart, duration);

    const clip: Clip =
      asset.type === "audio"
        ? { id: makeId("clip"), kind: "audio", trackId: track.id, start, duration, assetId, inPoint: 0, volume: 1 }
        : {
            id: makeId("clip"),
            kind: "media",
            trackId: track.id,
            start,
            duration,
            assetId,
            inPoint: 0,
            volume: 1,
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
          };

    set((state) => ({ clips: [...state.clips, clip], selectedClipId: clip.id }));
  },

  addTextClip: (atStart) => {
    const { tracks, clips, playhead } = get();
    const track = tracks.find((t) => t.type === "text");
    if (!track) return;

    const desiredStart = atStart ?? playhead;
    const start = resolveClipStart(clips, track.id, "", desiredStart, DEFAULT_TEXT_CLIP_DURATION);

    const clip: Clip = {
      id: makeId("clip"),
      kind: "text",
      trackId: track.id,
      start,
      duration: DEFAULT_TEXT_CLIP_DURATION,
      text: "テキストを入力",
      color: "#ffffff",
      fontSize: 6,
      bold: true,
      x: 50,
      y: 80,
    };

    set((state) => ({ clips: [...state.clips, clip], selectedClipId: clip.id }));
  },

  moveClip: (clipId, desiredStart) => {
    set((state) => {
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip) return state;
      const start = resolveClipStart(state.clips, clip.trackId, clipId, Math.max(0, desiredStart), clip.duration);
      return { clips: state.clips.map((c) => (c.id === clipId ? { ...c, start } : c)) };
    });
  },

  trimClipLeft: (clipId, desiredStart) => {
    set((state) => {
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip) return state;

      const originalEnd = clip.start + clip.duration;
      const others = state.clips.filter((c) => c.trackId === clip.trackId && c.id !== clipId);
      const prevEnd = Math.max(0, ...others.filter((o) => o.start < clip.start).map((o) => o.start + o.duration));

      let newStart = Math.max(0, prevEnd, desiredStart);
      newStart = Math.min(newStart, originalEnd - MIN_CLIP_DURATION);

      if (clip.kind !== "text") {
        const maxBack = clip.inPoint; // can't trim before the asset's own start
        newStart = Math.max(newStart, clip.start - maxBack);
      }

      const newDuration = originalEnd - newStart;
      const inPointDelta = newStart - clip.start;

      return {
        clips: state.clips.map((c) =>
          c.id === clipId
            ? c.kind === "text"
              ? { ...c, start: newStart, duration: newDuration }
              : { ...c, start: newStart, duration: newDuration, inPoint: c.inPoint + inPointDelta }
            : c,
        ),
      };
    });
  },

  trimClipRight: (clipId, desiredDuration) => {
    set((state) => {
      const clip = state.clips.find((c) => c.id === clipId);
      if (!clip) return state;

      const next = state.clips
        .filter((c) => c.trackId === clip.trackId && c.id !== clipId && c.start >= clip.start)
        .sort((a, b) => a.start - b.start)[0];
      const maxByNeighbor = next ? next.start - clip.start : Infinity;

      let maxByAsset = MAX_TEXT_DURATION;
      if (clip.kind !== "text") {
        const asset = state.assets.find((a) => a.id === clip.assetId);
        maxByAsset = asset ? asset.duration - clip.inPoint : Infinity;
      }

      const duration = Math.max(MIN_CLIP_DURATION, Math.min(desiredDuration, maxByNeighbor, maxByAsset));

      return { clips: state.clips.map((c) => (c.id === clipId ? { ...c, duration } : c)) };
    });
  },

  removeClip: (clipId) => {
    set((state) => ({
      clips: state.clips.filter((c) => c.id !== clipId),
      selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId,
    }));
  },

  selectClip: (clipId) => set({ selectedClipId: clipId }),

  updateClip: (clipId, patch) => {
    set((state) => ({
      clips: state.clips.map((c) => (c.id === clipId ? ({ ...c, ...patch } as Clip) : c)),
    }));
  },

  setPlayhead: (time) => {
    const total = totalTimelineDuration(get().clips);
    set({ playhead: Math.max(0, Math.min(time, total)) });
  },

  play: () => {
    const { playhead, clips } = get();
    const total = totalTimelineDuration(clips);
    if (playhead >= total) set({ playhead: 0 });
    set({ isPlaying: true });
  },
  pause: () => set({ isPlaying: false }),
  togglePlay: () => (get().isPlaying ? get().pause() : get().play()),

  setZoom: (pxPerSecond) => set({ pxPerSecond: Math.max(20, Math.min(300, pxPerSecond)) }),
}));

export function selectActiveClip(clips: Clip[], trackId: string, playhead: number): Clip | undefined {
  return clips.find((c) => c.trackId === trackId && playhead >= c.start && playhead < c.start + c.duration);
}
