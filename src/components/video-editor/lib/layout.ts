import type { Clip } from "../store/types";

/**
 * Finds the nearest start time >= 0 for a clip of the given duration on
 * `trackId` that doesn't overlap any other clip on that track. Runs a few
 * passes because snapping away from one neighbor can create a new overlap
 * with the next one down the line.
 */
export function resolveClipStart(
  clips: Clip[],
  trackId: string,
  clipId: string,
  desiredStart: number,
  duration: number,
): number {
  const others = clips
    .filter((c) => c.trackId === trackId && c.id !== clipId)
    .sort((a, b) => a.start - b.start);

  let start = Math.max(0, desiredStart);

  for (let pass = 0; pass < 5; pass += 1) {
    const hit = others.find((o) => start < o.start + o.duration && start + duration > o.start);
    if (!hit) break;
    const pushRight = hit.start + hit.duration;
    const pushLeft = Math.max(0, hit.start - duration);
    start = Math.abs(pushRight - desiredStart) <= Math.abs(pushLeft - desiredStart) ? pushRight : pushLeft;
  }

  return start;
}

/** Appends after the last clip on a track, or at t=0 if the track is empty. */
export function findAppendPoint(clips: Clip[], trackId: string): number {
  const onTrack = clips.filter((c) => c.trackId === trackId);
  if (onTrack.length === 0) return 0;
  return Math.max(...onTrack.map((c) => c.start + c.duration));
}

/** Clamps how far a clip's right edge can be dragged without overlapping the next clip on the track. */
export function maxDurationBeforeNextClip(clips: Clip[], trackId: string, clipId: string, start: number): number {
  const next = clips
    .filter((c) => c.trackId === trackId && c.id !== clipId && c.start >= start)
    .sort((a, b) => a.start - b.start)[0];
  return next ? next.start - start : Infinity;
}

export function totalTimelineDuration(clips: Clip[]): number {
  if (clips.length === 0) return 10;
  return Math.max(10, ...clips.map((c) => c.start + c.duration));
}
