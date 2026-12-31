import type { Bounds } from "@/lib/mindmap/layout";

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function safeFileName(text: string): string {
  return text.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 60) || "mindmap";
}

/** 画面の SVG から操作用の部品を除き、全体を PNG にする */
export async function svgToPng(svg: SVGSVGElement, bounds: Bounds): Promise<Blob> {
  const margin = 40;
  const w = bounds.w + margin * 2;
  const h = bounds.h + margin * 2;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll("[data-ui]").forEach((el) => el.remove());
  copy.querySelector("[data-world]")?.removeAttribute("transform");
  copy.removeAttribute("class");
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("viewBox", `${bounds.x - margin} ${bounds.y - margin} ${w} ${h}`);
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h));

  const image = new Image();
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await image.decode();

  // ブラウザの canvas 上限を超えない範囲で 2 倍の解像度にする
  const scale = Math.min(2, 8000 / w, 8000 / h, Math.sqrt(16_000_000 / (w * h)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
  );
}
