import type { Metadata } from "next";

import { MindMapLoader } from "@/components/mindmap/MindMapLoader";

export const metadata: Metadata = {
  title: "マインドマップ",
  description: "ブラウザだけで使えるシンプルなマインドマップ",
  robots: { index: false, follow: false },
};

export default function MindMapPage() {
  return <MindMapLoader />;
}
