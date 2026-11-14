import type { AssetType } from "../store/types";

export interface ProbedMedia {
  type: AssetType;
  name: string;
  url: string;
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
}

export function detectAssetType(file: File): AssetType | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  return null;
}

function captureVideoThumbnail(video: HTMLVideoElement): string | undefined {
  try {
    const targetWidth = 320;
    const ratio = video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 16 / 9;
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = Math.round(targetWidth / ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    // Thumbnail is a nice-to-have; a draw failure (e.g. codec quirk) shouldn't block the upload.
    return undefined;
  }
}

function probeVideo(file: File): Promise<ProbedMedia> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
    };

    video.onloadedmetadata = () => {
      const seekTo = Math.min(0.1, video.duration / 2 || 0);
      video.currentTime = seekTo;
    };
    video.onseeked = () => {
      const thumbnailUrl = captureVideoThumbnail(video);
      cleanup();
      resolve({
        type: "video",
        name: file.name,
        url,
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        thumbnailUrl,
      });
    };
    video.onerror = () => {
      cleanup();
      URL.revokeObjectURL(url);
      reject(new Error(`動画を読み込めませんでした: ${file.name}`));
    };
  });
}

function probeImage(file: File): Promise<ProbedMedia> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        type: "image",
        name: file.name,
        url,
        duration: 0,
        width: img.naturalWidth,
        height: img.naturalHeight,
        thumbnailUrl: url,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`画像を読み込めませんでした: ${file.name}`));
    };
    img.src = url;
  });
}

function probeAudio(file: File): Promise<ProbedMedia> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      resolve({
        type: "audio",
        name: file.name,
        url,
        duration: audio.duration,
      });
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`音声を読み込めませんでした: ${file.name}`));
    };
    audio.src = url;
  });
}

/** Reads a dropped/selected file's metadata (duration, dimensions, thumbnail) before it becomes an asset. */
export function probeMediaFile(file: File): Promise<ProbedMedia> {
  const type = detectAssetType(file);
  if (type === "video") return probeVideo(file);
  if (type === "image") return probeImage(file);
  if (type === "audio") return probeAudio(file);
  return Promise.reject(new Error(`未対応のファイル形式です: ${file.name}`));
}
