import { createMap, createNode, sanitizeMap, type MindMap } from "./tree";

export const STORAGE_KEY = "yanohide.mindmap.v1";

export type Library = { maps: MindMap[]; activeId: string };

function sample(): MindMap {
  return createMap(
    createNode("中心トピック", [
      createNode("使い方", [
        createNode("Tab で子トピック"),
        createNode("Enter で兄弟トピック"),
        createNode("そのまま入力で書き換え"),
      ]),
      createNode("アイデア", [createNode("思いつくまま書く"), createNode("ドラッグで並べ替え")]),
      createNode("次にやること"),
    ]),
  );
}

export function parseLibrary(json: string | null): Library | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as { maps?: unknown; activeIndex?: unknown };
    if (!Array.isArray(raw.maps)) return null;
    const maps = raw.maps.map(sanitizeMap).filter((m): m is MindMap => m !== null);
    if (maps.length === 0) return null;
    const index = typeof raw.activeIndex === "number" ? raw.activeIndex : 0;
    return { maps, activeId: (maps[index] ?? maps[0]).id };
  } catch {
    return null;
  }
}

export function serializeLibrary({ maps, activeId }: Library): string {
  return JSON.stringify({ maps, activeIndex: maps.findIndex((m) => m.id === activeId) });
}

export function loadLibrary(): Library {
  try {
    const json = localStorage.getItem(STORAGE_KEY);
    const library = parseLibrary(json);
    if (library) return library;
    // 読めないデータは上書きで失わないよう退避する
    if (json) localStorage.setItem(`${STORAGE_KEY}.unreadable`, json);
  } catch {
    // ストレージが使えない環境では保存なしで動かす
  }
  const map = sample();
  return { maps: [map], activeId: map.id };
}
