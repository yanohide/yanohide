"use client";

import dynamic from "next/dynamic";

// 文字幅の計測と保存データの読み込みにブラウザ API が要るため、SSR しない
export const MindMapLoader = dynamic(() => import("./MindMapApp"), {
  ssr: false,
  loading: () => <p style={{ padding: 24 }}>読み込み中…</p>,
});
