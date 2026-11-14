import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "動画エディター",
  description: "ブラウザで動く、アップロード起点のマルチレイヤー動画編集ツール。",
};

export default function VideoEditorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
