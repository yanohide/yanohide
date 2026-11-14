"use client";

import { useEffect } from "react";

import { totalTimelineDuration } from "../lib/layout";
import { useEditorStore } from "../store/editor-store";

/**
 * Drives the global playhead forward by real elapsed time while playing.
 * Individual media layers (video/audio elements) play natively for correct
 * audio, and separately self-correct against this clock if they drift.
 */
export function usePlaybackClock() {
  const isPlaying = useEditorStore((s) => s.isPlaying);

  useEffect(() => {
    if (!isPlaying) return;

    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;

      const { playhead, clips, setPlayhead, pause } = useEditorStore.getState();
      const total = totalTimelineDuration(clips);
      const next = playhead + dt;

      if (next >= total) {
        setPlayhead(total);
        pause();
        return;
      }

      setPlayhead(next);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);
}
