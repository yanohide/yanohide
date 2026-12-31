import { PALETTE, type LayoutMode, type MindNode, type Side } from "./tree";

export const FONT_FAMILY =
  "'Hiragino Sans', 'Yu Gothic UI', 'Noto Sans JP', 'Noto Sans CJK JP', system-ui, sans-serif";

export type NodeStyle = {
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  padX: number;
  padY: number;
  maxText: number;
};

export type Box = {
  node: MindNode;
  parentId: string | null;
  depth: number;
  side: Side;
  color: string;
  lines: string[];
  style: NodeStyle;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Bounds = { x: number; y: number; w: number; h: number };
export type Layout = { boxes: Box[]; byId: Map<string, Box>; bounds: Bounds };

const STYLES: NodeStyle[] = [
  { fontSize: 20, fontWeight: 700, lineHeight: 28, padX: 24, padY: 14, maxText: 320 },
  { fontSize: 16, fontWeight: 600, lineHeight: 23, padX: 16, padY: 9, maxText: 280 },
  { fontSize: 14, fontWeight: 400, lineHeight: 20, padX: 11, padY: 6, maxText: 280 },
];

const GAP_X = [72, 48, 40];
const GAP_Y = [22, 12, 10];

export type Measure = (text: string, style: NodeStyle) => number;

let context: CanvasRenderingContext2D | null = null;
export const measureWithCanvas: Measure = (text, style) => {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text.length * style.fontSize;
  context.font = `${style.fontWeight} ${style.fontSize}px ${FONT_FAMILY}`;
  return context.measureText(text).width;
};

/** 欧文は単語、和文は1文字を単位に折り返す */
function wrap(text: string, style: NodeStyle, measure: Measure): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (measure(paragraph, style) <= style.maxText) {
      out.push(paragraph);
      continue;
    }
    let line = "";
    for (const token of paragraph.match(/[\x21-\x7e]+|[\s\S]/gu) ?? []) {
      if (measure(line + token, style) <= style.maxText) {
        line += token;
        continue;
      }
      if (line) out.push(line.trimEnd());
      line = "";
      if (measure(token, style) <= style.maxText) {
        line = token.trimStart();
        continue;
      }
      for (const ch of token) {
        if (measure(line + ch, style) > style.maxText) {
          out.push(line);
          line = "";
        }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

export function computeLayout(
  root: MindNode,
  mode: LayoutMode,
  measure: Measure = measureWithCanvas,
): Layout {
  const boxes: Box[] = [];
  const spans = new Map<string, number>();
  const at = (list: number[], depth: number) => list[Math.min(depth, list.length - 1)];

  const makeBox = (node: MindNode, depth: number, side: Side, color: string, parentId: string | null): Box => {
    const style = STYLES[Math.min(depth, STYLES.length - 1)];
    const lines = wrap(node.text, style, measure);
    const textWidth = Math.max(style.fontSize * 2, ...lines.map((l) => measure(l, style)));
    return {
      node, parentId, depth, side, color, lines, style,
      x: 0,
      y: 0,
      w: Math.ceil(textWidth) + style.padX * 2,
      h: lines.length * style.lineHeight + style.padY * 2,
    };
  };

  type Item = { box: Box; children: Item[] };
  const build = (node: MindNode, depth: number, side: Side, color: string, parentId: string | null): Item => {
    const box = makeBox(node, depth, side, color, parentId);
    boxes.push(box);
    const children = node.collapsed
      ? []
      : node.children.map((c) => build(c, depth + 1, side, c.color ?? color, node.id));
    spans.set(node.id, Math.max(box.h, stackHeight(children, depth)));
    return { box, children };
  };
  const stackHeight = (items: Item[], depth: number) =>
    items.reduce((sum, i) => sum + spans.get(i.box.node.id)!, 0) +
    Math.max(0, items.length - 1) * at(GAP_Y, depth);

  const place = (parent: Box, items: Item[]) => {
    let y = parent.y + parent.h / 2 - stackHeight(items, parent.depth) / 2;
    for (const { box, children } of items) {
      const span = spans.get(box.node.id)!;
      const gap = at(GAP_X, parent.depth);
      box.y = y + span / 2 - box.h / 2;
      box.x = box.side === "right" ? parent.x + parent.w + gap : parent.x - gap - box.w;
      place(box, children);
      y += span + at(GAP_Y, parent.depth);
    }
  };

  const rootBox = makeBox(root, 0, "right", "#26323f", null);
  rootBox.x = -rootBox.w / 2;
  rootBox.y = -rootBox.h / 2;
  boxes.push(rootBox);
  const branches = root.children.map((c, i) =>
    build(
      c,
      1,
      mode === "right" ? "right" : (c.side ?? "right"),
      c.color ?? PALETTE[i % PALETTE.length],
      root.id,
    ),
  );
  place(rootBox, branches.filter((b) => b.box.side === "right"));
  place(rootBox, branches.filter((b) => b.box.side === "left"));

  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return {
    boxes,
    byId: new Map(boxes.map((b) => [b.node.id, b])),
    bounds: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
  };
}

export function edgePath(parent: Box, child: Box): string {
  const right = child.side === "right";
  const x1 = parent.depth === 0 ? 0 : right ? parent.x + parent.w : parent.x;
  const y1 = parent.y + parent.h / 2;
  const x2 = right ? child.x : child.x + child.w;
  const y2 = child.y + child.h / 2;
  // 中心からの線はトピックの縁を出てから曲げる
  const edge = parent.depth === 0 ? (right ? parent.x + parent.w : parent.x) : x1;
  const mid = (edge + x2) / 2;
  return `M${x1},${y1} L${edge},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
}

export type Direction = "up" | "down" | "left" | "right";

export function navigate(layout: Layout, id: string, dir: Direction): string {
  const box = layout.byId.get(id);
  if (!box) return id;
  if (dir === "left" || dir === "right") {
    const outward = box.depth === 0 || box.side === dir;
    if (!outward) return box.parentId ?? id;
    const kids = layout.boxes.filter((b) => b.parentId === id && b.side === dir);
    const cy = box.y + box.h / 2;
    kids.sort((a, b) => Math.abs(a.y + a.h / 2 - cy) - Math.abs(b.y + b.h / 2 - cy));
    return kids[0]?.node.id ?? id;
  }
  const column = layout.boxes
    .filter((b) => b.depth === box.depth && b.side === box.side)
    .sort((a, b) => a.y - b.y);
  const next = column[column.indexOf(box) + (dir === "up" ? -1 : 1)];
  return next?.node.id ?? id;
}
