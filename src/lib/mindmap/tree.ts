export type Side = "left" | "right";
export type LayoutMode = "both" | "right";

export type MindNode = {
  id: string;
  text: string;
  children: MindNode[];
  collapsed?: boolean;
  /** 枝の色。未指定なら親の色を引き継ぐ */
  color?: string;
  /** 中心トピック直下の枝だけが持つ */
  side?: Side;
};

export type MindMap = {
  id: string;
  layout: LayoutMode;
  root: MindNode;
};

export type DropTarget = {
  parentId: string;
  index: number;
  side?: Side;
};

export const PALETTE = [
  "#2563a8",
  "#c2453d",
  "#2f7d4f",
  "#a85500",
  "#7a4fb0",
  "#0f7680",
  "#b03a76",
  "#56606e",
];

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function createNode(text: string, children: MindNode[] = []): MindNode {
  return { id: newId(), text, children };
}

/** 中心トピック直下の枝に、色と左右の割り当てを補う */
export function normalizeRoot(root: MindNode): MindNode {
  const used = new Set(root.children.map((c) => c.color).filter(Boolean));
  let left = root.children.filter((c) => c.side === "left").length;
  let right = root.children.filter((c) => c.side === "right").length;
  const { side: _side, color: _color, collapsed: _collapsed, ...rest } = root;
  void _side;
  void _color;
  void _collapsed;
  return {
    ...rest,
    children: root.children.map((child, i) => {
      if (child.color && child.side) return child;
      const color =
        child.color ??
        PALETTE.find((c) => !used.has(c)) ??
        PALETTE[i % PALETTE.length];
      used.add(color);
      let side = child.side;
      if (!side) {
        side = right <= left ? "right" : "left";
        if (side === "right") right++;
        else left++;
      }
      return { ...child, color, side };
    }),
  };
}

export function createMap(root: MindNode): MindMap {
  return { id: newId(), layout: "both", root: normalizeRoot(root) };
}

export function findNode(root: MindNode, id: string): MindNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

export function findParent(root: MindNode, id: string): MindNode | null {
  for (const child of root.children) {
    if (child.id === id) return root;
    const hit = findParent(child, id);
    if (hit) return hit;
  }
  return null;
}

/** 変更のない部分木は同じ参照のまま返す */
export function updateNode(
  root: MindNode,
  id: string,
  fn: (node: MindNode) => MindNode,
): MindNode {
  if (root.id === id) return fn(root);
  let changed = false;
  const children = root.children.map((child) => {
    const next = updateNode(child, id, fn);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

export function setText(root: MindNode, id: string, text: string): MindNode {
  const value = text.replace(/\s+$/, "");
  if (!value.trim()) return root;
  return updateNode(root, id, (n) => (n.text === value ? n : { ...n, text: value }));
}

export function insertNode(root: MindNode, node: MindNode, target: DropTarget): MindNode {
  const next = updateNode(root, target.parentId, (parent) => {
    const children = parent.children.slice();
    children.splice(target.index, 0, { ...node, side: target.side });
    return { ...parent, children, collapsed: false };
  });
  return normalizeRoot(next);
}

export function removeNode(root: MindNode, id: string): MindNode {
  const parent = findParent(root, id);
  if (!parent) return root;
  return updateNode(root, parent.id, (p) => ({
    ...p,
    children: p.children.filter((c) => c.id !== id),
  }));
}

/** target.index は移動前の並びでの位置 */
export function moveNode(root: MindNode, id: string, target: DropTarget): MindNode {
  const node = findNode(root, id);
  const from = findParent(root, id);
  if (!node || !from || findNode(node, target.parentId)) return root;
  const fromIndex = from.children.indexOf(node);
  const index =
    from.id === target.parentId && fromIndex < target.index ? target.index - 1 : target.index;
  // 枝の色は、中心直下どうしの移動でだけ保ち、それ以外は移動先に合わせる
  const keepColor = from.id === root.id && target.parentId === root.id;
  const moved = keepColor ? node : { ...node, color: undefined };
  return insertNode(removeNode(root, id), moved, { ...target, index });
}

/** 削除後に選択するトピック */
export function neighborId(root: MindNode, id: string): string {
  const parent = findParent(root, id);
  if (!parent) return root.id;
  const i = parent.children.findIndex((c) => c.id === id);
  return (parent.children[i + 1] ?? parent.children[i - 1] ?? parent).id;
}

export function countDescendants(node: MindNode): number {
  return node.children.reduce((sum, c) => sum + 1 + countDescendants(c), 0);
}

// ---- 読み込み・書き出し ----

const HEX = /^#[0-9a-f]{6}$/i;

function sanitizeNode(value: unknown): MindNode | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.text !== "string") return null;
  const node = createNode(
    raw.text,
    Array.isArray(raw.children)
      ? raw.children.map(sanitizeNode).filter((n): n is MindNode => n !== null)
      : [],
  );
  if (raw.collapsed === true) node.collapsed = true;
  if (typeof raw.color === "string" && HEX.test(raw.color)) node.color = raw.color;
  if (raw.side === "left" || raw.side === "right") node.side = raw.side;
  return node;
}

/** 外部データを検証して取り込む。ID は重複を避けるため振り直す */
export function sanitizeMap(value: unknown): MindMap | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const root = sanitizeNode(raw.root);
  if (!root) return null;
  return { ...createMap(root), layout: raw.layout === "right" ? "right" : "both" };
}

export function toMarkdown(root: MindNode): string {
  const inline = (text: string) => text.replace(/\n/g, "<br>");
  const lines = [`# ${inline(root.text)}`, ""];
  const walk = (node: MindNode, depth: number) => {
    lines.push(`${"  ".repeat(depth)}- ${inline(node.text)}`);
    node.children.forEach((c) => walk(c, depth + 1));
  };
  root.children.forEach((c) => walk(c, 0));
  return lines.join("\n") + "\n";
}

/** 見出し・箇条書き・段落を階層として読む */
export function fromMarkdown(source: string, fallbackTitle: string): MindNode | null {
  const top = createNode(fallbackTitle);
  // 見出しは 1〜6、箇条書きは 10 + インデント幅を深さとして扱う
  const stack: { level: number; node: MindNode }[] = [{ level: 0, node: top }];
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    const indent = /^\s*/.exec(line)![0].replace(/\t/g, "    ").length;
    const level = heading ? heading[1].length : 10 + indent;
    const text = (heading ? heading[2] : line.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ""))
      .replace(/<br\s*\/?>/gi, "\n")
      .trim();
    if (!text) continue;
    while (stack[stack.length - 1].level >= level) stack.pop();
    const node = createNode(text);
    stack[stack.length - 1].node.children.push(node);
    stack.push({ level, node });
  }
  if (top.children.length === 0) return null;
  return top.children.length === 1 ? top.children[0] : top;
}
