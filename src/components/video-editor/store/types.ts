export type AssetType = "video" | "image" | "audio";

export interface MediaAsset {
  id: string;
  type: AssetType;
  name: string;
  url: string;
  /** Usable length in seconds. Images get a large sentinel since they have no intrinsic duration. */
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
}

export type TrackType = "text" | "media" | "audio";

export interface Track {
  id: string;
  type: TrackType;
  name: string;
}

interface ClipBase {
  id: string;
  trackId: string;
  /** Position on the global timeline, in seconds. */
  start: number;
  /** Visible length on the timeline, in seconds. */
  duration: number;
}

export interface MediaClip extends ClipBase {
  kind: "media";
  assetId: string;
  /** Trim-in point within the source asset, in seconds. */
  inPoint: number;
  volume: number;
  opacity: number;
  /** Position offset as a percentage of the layer's own box (CSS translate %). */
  x: number;
  y: number;
  scale: number;
}

export interface AudioClip extends ClipBase {
  kind: "audio";
  assetId: string;
  inPoint: number;
  volume: number;
}

export interface TextClip extends ClipBase {
  kind: "text";
  text: string;
  color: string;
  /** Font size in cqw (relative to the preview frame width) so it scales with the canvas. */
  fontSize: number;
  bold: boolean;
  x: number;
  y: number;
}

export type Clip = MediaClip | AudioClip | TextClip;

/** Images have no natural end, so give them a generous ceiling for trim-out clamping. */
export const IMAGE_MAX_DURATION = 3600;

export const MIN_CLIP_DURATION = 0.2;
export const MAX_TEXT_DURATION = 120;
