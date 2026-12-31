"use client";

import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";

import {
  computeLayout,
  edgePath,
  FONT_FAMILY,
  navigate,
  type Box,
  type Direction,
  type Layout,
} from "@/lib/mindmap/layout";
import {
  loadLibrary,
  parseLibrary,
  serializeLibrary,
  STORAGE_KEY,
  type Library,
} from "@/lib/mindmap/storage";
import {
  countDescendants,
  createMap,
  createNode,
  findNode,
  findParent,
  fromMarkdown,
  insertNode,
  moveNode,
  neighborId,
  PALETTE,
  removeNode,
  sanitizeMap,
  setText,
  toMarkdown,
  updateNode,
  type DropTarget,
  type LayoutMode,
  type MindMap,
  type MindNode,
} from "@/lib/mindmap/tree";

import { download, safeFileName, svgToPng } from "./export";
import styles from "./mindmap.module.css";

type Snapshot = Pick<MindMap, "root" | "layout">;
type State = Library & { selectedId: string | null; past: Snapshot[]; future: Snapshot[] };
type Action =
  | { type: "change"; next: Partial<Snapshot>; select?: string | null }
  | { type: "select"; id: string | null }
  | { type: "undo" | "redo" }
  | { type: "open"; id: string }
  | { type: "add"; map: MindMap }
  | { type: "delete" }
  | { type: "external"; library: Library };

type View = { x: number; y: number; k: number };
type Drop = DropTarget & { overId: string; place: "into" | "before" | "after" };
type Gesture =
  | { kind: "pan"; startX: number; startY: number; view: View; moved: boolean }
  | { kind: "node"; id: string; startX: number; startY: number; moved: boolean }
  | { kind: "pinch"; distance: number; midX: number; midY: number; view: View };

const HISTORY_LIMIT = 200;
const MIN_PHONE_ZOOM = 0.7;
/** iOS は 16px 未満の入力欄で画面を拡大するため、大きく作って縮小表示する */
const INPUT_SCALE = 2;
const NEW_TOPIC = "新しいトピック";

const activeMap = (s: Library) => s.maps.find((m) => m.id === s.activeId) ?? s.maps[0];
const open = (library: Library): State => ({
  ...library,
  selectedId: activeMap(library).root.id,
  past: [],
  future: [],
});

function reducer(state: State, action: Action): State {
  const map = activeMap(state);
  const put = (next: Partial<Snapshot>) =>
    state.maps.map((m) => (m === map ? { ...m, ...next } : m));
  const now: Snapshot = { root: map.root, layout: map.layout };
  const keepSelection = (root: MindNode) =>
    state.selectedId && findNode(root, state.selectedId) ? state.selectedId : root.id;

  switch (action.type) {
    case "change": {
      const selectedId = action.select === undefined ? state.selectedId : action.select;
      const { root = map.root, layout = map.layout } = action.next;
      if (root === map.root && layout === map.layout) return { ...state, selectedId };
      return {
        ...state,
        maps: put({ root, layout }),
        selectedId,
        past: [...state.past, now].slice(-HISTORY_LIMIT),
        future: [],
      };
    }
    case "select":
      return { ...state, selectedId: action.id };
    case "undo": {
      const prev = state.past.at(-1);
      if (!prev) return state;
      return {
        ...state,
        maps: put(prev),
        selectedId: keepSelection(prev.root),
        past: state.past.slice(0, -1),
        future: [now, ...state.future],
      };
    }
    case "redo": {
      const [next, ...future] = state.future;
      if (!next) return state;
      return {
        ...state,
        maps: put(next),
        selectedId: keepSelection(next.root),
        past: [...state.past, now],
        future,
      };
    }
    case "open":
      return open({ maps: state.maps, activeId: action.id });
    case "add":
      return open({ maps: [...state.maps, action.map], activeId: action.map.id });
    case "delete": {
      const rest = state.maps.filter((m) => m !== map);
      const maps = rest.length ? rest : [createMap(createNode("中心トピック"))];
      return open({ maps, activeId: maps[0].id });
    }
    case "external":
      return open(action.library);
  }
}

const clampZoom = (k: number) => Math.min(3, Math.max(0.15, k));
const isFinePointer = () => window.matchMedia("(pointer: fine)").matches;

/** ポインタ位置から、ドラッグ中のトピックの落とし先を決める */
function findDrop(root: MindNode, layout: Layout, dragId: string, x: number, y: number): Drop | null {
  const dragged = findNode(root, dragId);
  if (!dragged) return null;
  const over = layout.boxes.find(
    (b) => x >= b.x - 12 && x <= b.x + b.w + 12 && y >= b.y - 6 && y <= b.y + b.h + 6,
  );
  if (!over || findNode(dragged, over.node.id)) return null;
  const overId = over.node.id;
  if (over.depth === 0) {
    const side = x < over.x + over.w / 2 ? "left" : "right";
    return { overId, place: "into", parentId: overId, index: over.node.children.length, side };
  }
  const ratio = (y - over.y) / over.h;
  if (ratio > 0.28 && ratio < 0.72) {
    return { overId, place: "into", parentId: overId, index: over.node.children.length };
  }
  const parent = findParent(root, overId)!;
  const index = parent.children.findIndex((c) => c.id === overId);
  const place = ratio <= 0.28 ? "before" : "after";
  return {
    overId,
    place,
    parentId: parent.id,
    index: place === "before" ? index : index + 1,
    side: over.node.side,
  };
}

export default function MindMapApp() {
  const [state, dispatch] = useReducer(reducer, null, () => open(loadLibrary()));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; drop: Drop | null } | null>(null);
  const [panel, setPanel] = useState<"file" | "color" | "help" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef({ id: "", time: 0 });
  const firstFit = useRef(true);

  const map = activeMap(state);
  const { selectedId } = state;

  // 入力途中の文字も、その場でレイアウトに反映する
  const layout = useMemo(() => {
    const root = editingId
      ? updateNode(map.root, editingId, (n) => ({ ...n, text: draft }))
      : map.root;
    return computeLayout(root, map.layout);
  }, [map.root, map.layout, editingId, draft]);

  const selected = selectedId ? layout.byId.get(selectedId) : undefined;

  // ---- 表示位置 ----

  const fitView = (target: Layout, stage = size): View => {
    const { bounds } = target;
    const pad = stage.w < 700 ? 24 : 64;
    const k = clampZoom(
      Math.min(1, (stage.w - pad * 2) / bounds.w, (stage.h - pad * 2 - 60) / bounds.h),
    );
    return { k, x: -(bounds.x + bounds.w / 2) * k, y: -(bounds.y + bounds.h / 2) * k - 20 };
  };

  /** 画面外にはみ出したトピックだけ、見える位置まで動かす */
  const reveal = (target: Layout, id: string) => {
    const b = target.byId.get(id);
    if (!b || !size.w) return;
    setView((v) => {
      const shift = (from: number, to: number, half: number, before: number, after: number) => {
        if (from < -half + before) return -half + before - from;
        if (to > half - after) return half - after - to;
        return 0;
      };
      const left = v.x + b.x * v.k;
      const top = v.y + b.y * v.k;
      const dx = shift(left, left + b.w * v.k, size.w / 2, 24, 24);
      const dy = shift(top, top + b.h * v.k, size.h / 2, 24, 90);
      return dx || dy ? { ...v, x: v.x + dx, y: v.y + dy } : v;
    });
  };

  const zoomAt = (factor: number, cx = 0, cy = 0) =>
    setView((v) => {
      const k = clampZoom(v.k * factor);
      const r = k / v.k;
      return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r };
    });

  useEffect(() => {
    const stage = stageRef.current!;
    const observer = new ResizeObserver(([entry]) => {
      const next = { w: entry.contentRect.width, h: entry.contentRect.height };
      setSize(next);
      if (firstFit.current && next.w) {
        firstFit.current = false;
        const fit = fitView(layout, next);
        // 狭い画面では、読めないほど縮めずに中心トピックから見せる
        setView(next.w < 700 && fit.k < MIN_PHONE_ZOOM ? { x: 0, y: -20, k: MIN_PHONE_ZOOM } : fit);
      }
    });
    observer.observe(stage);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = stage.getBoundingClientRect();
        zoomAt(
          Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01),
          e.clientX - rect.left - rect.width / 2,
          e.clientY - rect.top - rect.height / 2,
        );
      } else {
        const unit = e.deltaMode === 1 ? 16 : 1;
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        setView((v) => ({ ...v, x: v.x - dx * unit, y: v.y - dy * unit }));
      }
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      stage.removeEventListener("wheel", onWheel);
    };
    // 初回の全体表示にだけ最初の layout を使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 保存 ----

  useEffect(() => {
    try {
      const json = serializeLibrary({ maps: state.maps, activeId: state.activeId });
      if (localStorage.getItem(STORAGE_KEY) !== json) localStorage.setItem(STORAGE_KEY, json);
    } catch {
      setTimeout(() =>
        setNotice("ブラウザに保存できませんでした。「ファイル」から JSON で書き出してください。"),
      );
    }
  }, [state.maps, state.activeId]);

  // 別タブでの変更を取り込み、古い内容で上書きしないようにする
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const library = parseLibrary(e.newValue);
      if (!library) return;
      setEditingId(null);
      setDraft("");
      dispatch({ type: "external", library });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // 選択中は見えない入力欄にフォーカスを置き、日本語入力もそのまま始められるようにする
  useEffect(() => {
    if (selectedId && isFinePointer()) inputRef.current?.focus({ preventScroll: true });
  }, [selectedId, state.activeId]);

  // ---- 編集 ----

  const currentRoot = () => (editingId ? setText(map.root, editingId, draft) : map.root);

  const endEdit = () => {
    setEditingId(null);
    setDraft("");
  };

  /** 入力中の文字を確定したうえで変更を適用する */
  const apply = (root: MindNode, select: string | null | undefined, mode: LayoutMode = map.layout) => {
    endEdit();
    dispatch({ type: "change", next: { root, layout: mode }, select });
    if (select) reveal(computeLayout(root, mode), select);
  };

  const commitEdit = () => {
    if (editingId) apply(currentRoot(), undefined);
  };

  /** 次のキー入力より前に全選択を終えるため、同期的に描画する */
  const beginInput = (node: MindNode) => {
    flushSync(() => {
      setEditingId(node.id);
      setDraft(node.text);
    });
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  };

  const startEdit = (id: string) => {
    const root = currentRoot();
    const node = findNode(root, id);
    if (!node) return;
    apply(root, id);
    beginInput(node);
  };

  const addTopic = (kind: "child" | "sibling") => {
    if (!selectedId) return;
    const root = currentRoot();
    const parent = kind === "sibling" ? findParent(root, selectedId) : null;
    const node = createNode(NEW_TOPIC);
    let target: DropTarget;
    if (parent) {
      const index = parent.children.findIndex((c) => c.id === selectedId);
      target = { parentId: parent.id, index: index + 1, side: parent.children[index].side };
    } else {
      const owner = findNode(root, selectedId)!;
      target = { parentId: owner.id, index: owner.children.length };
    }
    apply(insertNode(root, node, target), node.id);
    if (!isFinePointer()) {
      beginInput(node);
    }
  };

  const deleteSelected = () => {
    if (!selectedId || selectedId === map.root.id) return;
    const root = currentRoot();
    apply(removeNode(root, selectedId), neighborId(root, selectedId));
  };

  const toggleCollapsed = (id: string) => {
    const root = currentRoot();
    const node = findNode(root, id);
    if (!node || id === root.id || node.children.length === 0) return;
    // 畳んだ枝の中を選択していたら、見えている親を選び直す
    const select = selectedId && findNode(node, selectedId) ? id : undefined;
    apply(updateNode(root, id, (n) => ({ ...n, collapsed: !n.collapsed })), select);
  };

  const setColor = (color: string) => {
    if (!selectedId || selectedId === map.root.id) return;
    apply(updateNode(currentRoot(), selectedId, (n) => ({ ...n, color })), undefined);
  };

  const history = (type: "undo" | "redo") => {
    endEdit();
    dispatch({ type });
  };

  const onKeyDown = (e: KeyboardEvent | ReactKeyboardEvent) => {
    // 変換中の Enter などは IME に任せる
    const native = "nativeEvent" in e ? e.nativeEvent : e;
    if (native.isComposing || e.keyCode === 229) return;
    const mod = e.ctrlKey || e.metaKey;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };

    if (editingId) {
      if (e.key === "Enter" && !e.shiftKey) run(commitEdit);
      else if (e.key === "Escape") run(endEdit);
      else if (e.key === "Tab") run(() => addTopic("child"));
      return;
    }
    if (mod) {
      const key = e.key.toLowerCase();
      if (key === "z") run(() => history(e.shiftKey ? "redo" : "undo"));
      else if (key === "y") run(() => history("redo"));
      else if (key === "/" && selectedId) run(() => toggleCollapsed(selectedId));
      else if (key === "0") run(() => setView(fitView(layout)));
      return;
    }
    if (e.key === "Escape") {
      if (panel) setPanel(null);
      else {
        dispatch({ type: "select", id: null });
        inputRef.current?.blur();
      }
      return;
    }
    if (!selectedId) return;
    if (e.key === "Tab" && !e.shiftKey) run(() => addTopic("child"));
    else if (e.key === "Enter") run(() => addTopic("sibling"));
    else if (e.key === "Delete" || e.key === "Backspace") run(deleteSelected);
    else if (e.key === "F2") run(() => startEdit(selectedId));
    else if (e.key.startsWith("Arrow")) {
      run(() => {
        const id = navigate(layout, selectedId, e.key.slice(5).toLowerCase() as Direction);
        dispatch({ type: "select", id });
        reveal(layout, id);
      });
    }
  };

  // 入力欄にフォーカスがない場合（タッチ端末に外付けキーボードなど）
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.target === document.body) onKeyDown(e);
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  });

  // ---- ポインタ操作 ----

  const toLocal = (e: ReactPointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 };
  };
  const pinchOf = () => {
    const [a, b] = [...pointers.current.values()];
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    setPanel(null);
    const target = e.target as Element;
    const toggle = target.closest("[data-toggle]")?.getAttribute("data-toggle");
    if (toggle) {
      toggleCollapsed(toggle);
      return;
    }
    const p = toLocal(e);
    pointers.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      setDrag(null);
      gesture.current = { kind: "pinch", ...pinchOf(), view };
      return;
    }
    if (pointers.current.size > 2) return;

    const id = target.closest("[data-node]")?.getAttribute("data-node");
    if (editingId && id !== editingId) commitEdit();
    if (id && e.button === 0) {
      dispatch({ type: "select", id });
      if (isFinePointer()) inputRef.current?.focus({ preventScroll: true });
      gesture.current = { kind: "node", id, startX: p.x, startY: p.y, moved: false };
    } else {
      gesture.current = { kind: "pan", startX: p.x, startY: p.y, view, moved: false };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const p = toLocal(e);
    pointers.current.set(e.pointerId, p);
    if (g.kind === "pinch") {
      if (pointers.current.size < 2) return;
      const now = pinchOf();
      const k = clampZoom((g.view.k * now.distance) / g.distance);
      const r = k / g.view.k;
      setView({ k, x: now.midX - (g.midX - g.view.x) * r, y: now.midY - (g.midY - g.view.y) * r });
      return;
    }
    if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) < 6) return;
    g.moved = true;
    if (g.kind === "pan") {
      setView({ ...g.view, x: g.view.x + p.x - g.startX, y: g.view.y + p.y - g.startY });
    } else if (g.id !== map.root.id) {
      const x = (p.x - view.x) / view.k;
      const y = (p.y - view.y) / view.k;
      setDrag({ id: g.id, x, y, drop: findDrop(map.root, layout, g.id, x, y) });
    }
  };

  const onPointerEnd = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    // ピンチの片方の指を離したあとは、残った指では何も動かさない
    if (g?.kind === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    setDrag(null);
    if (!g || e.type === "pointercancel") return;
    if (g.kind === "pan") {
      if (!g.moved && e.button === 0) {
        dispatch({ type: "select", id: null });
        inputRef.current?.blur();
      }
      return;
    }
    if (g.moved) {
      if (drag?.drop) apply(moveNode(map.root, g.id, drag.drop), g.id);
      return;
    }
    const now = e.timeStamp;
    if (lastTap.current.id === g.id && now - lastTap.current.time < 400) {
      lastTap.current = { id: "", time: 0 };
      startEdit(g.id);
    } else {
      lastTap.current = { id: g.id, time: now };
    }
  };

  // ---- ファイル ----

  const openMap = (next: MindMap, action: Action) => {
    commitEdit();
    dispatch(action);
    setView(fitView(computeLayout(next.root, next.layout)));
    setPanel(null);
  };
  const addMap = (next: MindMap) => openMap(next, { type: "add", map: next });

  const exportFile = async (kind: "json" | "md" | "png") => {
    setPanel(null);
    const root = currentRoot();
    const name = safeFileName(root.text);
    commitEdit();
    if (kind === "json") {
      const body = JSON.stringify({ layout: map.layout, root }, null, 2);
      download(new Blob([body], { type: "application/json" }), `${name}.json`);
    } else if (kind === "md") {
      download(new Blob([toMarkdown(root)], { type: "text/markdown" }), `${name}.md`);
    } else {
      try {
        download(await svgToPng(svgRef.current!, layout.bounds), `${name}.png`);
      } catch {
        setNotice("画像を作れませんでした。");
      }
    }
  };

  const importFile = async (file: File) => {
    setPanel(null);
    const text = await file.text();
    let next: MindMap | null = null;
    if (/\.json$/i.test(file.name)) {
      try {
        next = sanitizeMap(JSON.parse(text));
      } catch {
        next = null;
      }
    } else {
      const root = fromMarkdown(text, file.name.replace(/\.[^.]+$/, ""));
      next = root && createMap(root);
    }
    if (next) addMap(next);
    else setNotice(`「${file.name}」はマインドマップとして読み込めませんでした。`);
  };

  const deleteMap = () => {
    setPanel(null);
    if (!window.confirm(`「${map.root.text}」を削除します。元に戻せません。`)) return;
    endEdit();
    const next = state.maps.find((m) => m !== map);
    dispatch({ type: "delete" });
    if (next) setView(fitView(computeLayout(next.root, next.layout)));
    else setView({ x: 0, y: 0, k: 1 });
  };

  // ---- 描画 ----

  const inputBox = (editingId && layout.byId.get(editingId)) || selected;
  const canStyle = Boolean(selected && selected.depth > 0);
  const draggedBox = drag && layout.byId.get(drag.id);

  return (
    <div className={styles.app}>
      <header className={styles.bar}>
        <select
          className={styles.picker}
          aria-label="マップを選ぶ"
          value={map.id}
          onChange={(e) => {
            const next = state.maps.find((m) => m.id === e.target.value);
            if (next) openMap(next, { type: "open", id: next.id });
          }}
        >
          {state.maps.map((m) => (
            <option key={m.id} value={m.id}>
              {m.root.text.replace(/\n/g, " ")}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => addMap(createMap(createNode("中心トピック")))}>
          新規
        </button>
        <button
          type="button"
          aria-expanded={panel === "file"}
          onClick={() => setPanel(panel === "file" ? null : "file")}
        >
          ファイル
        </button>
        <span className={styles.spacer} />
        <button type="button" disabled={!state.past.length} onClick={() => history("undo")}>
          元に戻す
        </button>
        <button type="button" disabled={!state.future.length} onClick={() => history("redo")}>
          やり直す
        </button>
        <button
          type="button"
          className={styles.helpButton}
          aria-expanded={panel === "help"}
          onClick={() => setPanel(panel === "help" ? null : "help")}
        >
          操作
        </button>

        {panel === "file" && (
          <div className={`${styles.panel} ${styles.filePanel}`}>
            <button type="button" onClick={() => fileRef.current?.click()}>
              開く（JSON・Markdown）
            </button>
            <button type="button" onClick={() => exportFile("png")}>PNG 画像で書き出す</button>
            <button type="button" onClick={() => exportFile("md")}>Markdown で書き出す</button>
            <button type="button" onClick={() => exportFile("json")}>JSON で書き出す</button>
            <button type="button" className={styles.danger} onClick={deleteMap}>
              このマップを削除
            </button>
          </div>
        )}
        {panel === "help" && (
          <dl className={`${styles.panel} ${styles.helpPanel}`}>
            <dt>Tab</dt><dd>子トピックを追加</dd>
            <dt>Enter</dt><dd>兄弟トピックを追加</dd>
            <dt>文字入力</dt><dd>選択中のトピックを書き換え</dd>
            <dt>F2・ダブルクリック</dt><dd>続きから編集</dd>
            <dt>Shift + Enter</dt><dd>編集中に改行</dd>
            <dt>Delete</dt><dd>削除</dd>
            <dt>矢印キー</dt><dd>選択を移動</dd>
            <dt>Ctrl + /</dt><dd>枝を折りたたむ</dd>
            <dt>Ctrl + Z / Y</dt><dd>元に戻す・やり直す</dd>
            <dt>Ctrl + ホイール</dt><dd>拡大・縮小</dd>
            <dt>Ctrl + 0</dt><dd>全体を表示</dd>
          </dl>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".json,.md,.markdown,.txt"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </header>

      <div ref={stageRef} className={styles.stage}>
        <svg
          ref={svgRef}
          className={drag ? `${styles.canvas} ${styles.dragging}` : styles.canvas}
          role="img"
          aria-label={`マインドマップ: ${map.root.text}`}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <g
            data-world
            transform={`translate(${size.w / 2 + view.x},${size.h / 2 + view.y}) scale(${view.k})`}
          >
            {layout.boxes.map((box) => {
              const parent = box.parentId && layout.byId.get(box.parentId);
              return parent ? (
                <path
                  key={box.node.id}
                  d={edgePath(parent, box)}
                  fill="none"
                  stroke={box.color}
                  strokeWidth={box.depth === 1 ? 3 : 1.75}
                  strokeLinecap="round"
                />
              ) : null;
            })}
            {layout.boxes.map((box) => (
              <Topic
                key={box.node.id}
                box={box}
                selected={box.node.id === selectedId}
                faded={box.node.id === drag?.id}
              />
            ))}
            {drag?.drop && <DropMark box={layout.byId.get(drag.drop.overId)!} place={drag.drop.place} />}
            {drag && draggedBox && (
              <g data-ui transform={`translate(${drag.x + 10},${drag.y + 10})`} opacity={0.85}>
                <rect width={draggedBox.w} height={draggedBox.h} rx={8} fill="#fff" stroke={draggedBox.color} />
                <TopicText box={draggedBox} x={0} y={0} fill="#1f2933" />
              </g>
            )}
          </g>
        </svg>

        <textarea
          ref={inputRef}
          className={editingId ? `${styles.input} ${styles.editing}` : styles.input}
          aria-label="トピックの文字"
          tabIndex={editingId ? 0 : -1}
          value={draft}
          spellCheck={false}
          style={
            inputBox && {
              left: size.w / 2 + view.x + inputBox.x * view.k,
              top: size.h / 2 + view.y + inputBox.y * view.k,
              // 次の1文字で折り返さないよう少し余裕を持たせる
              width: (inputBox.w + (editingId ? 6 : 0)) * INPUT_SCALE,
              height: inputBox.h * INPUT_SCALE,
              transform: `scale(${view.k / INPUT_SCALE})`,
              padding: `${inputBox.style.padY * INPUT_SCALE}px ${inputBox.style.padX * INPUT_SCALE}px`,
              fontFamily: FONT_FAMILY,
              fontSize: inputBox.style.fontSize * INPUT_SCALE,
              fontWeight: inputBox.style.fontWeight,
              lineHeight: `${inputBox.style.lineHeight * INPUT_SCALE}px`,
              outlineColor: inputBox.color,
            }
          }
          onKeyDown={onKeyDown}
          onCompositionStart={() => {
            if (!editingId && selectedId) setEditingId(selectedId);
          }}
          onChange={(e) => {
            if (!selectedId) return;
            if (!editingId) setEditingId(selectedId);
            setDraft(e.target.value);
          }}
          onBlur={commitEdit}
        />

        {notice && (
          <div className={styles.notice} role="alert">
            {notice}
            <button type="button" onClick={() => setNotice(null)}>閉じる</button>
          </div>
        )}

        {/* 押しても入力欄のフォーカスを奪わない */}
        <div className={styles.dock} onMouseDown={(e) => e.preventDefault()}>
          {panel === "color" && canStyle && (
            <div className={`${styles.panel} ${styles.colorPanel}`}>
              {PALETTE.map((color, i) => (
                <button
                  key={color}
                  type="button"
                  className={styles.swatch}
                  style={{ background: color }}
                  aria-label={`色 ${i + 1}`}
                  aria-pressed={selected?.color === color}
                  onClick={() => setColor(color)}
                />
              ))}
            </div>
          )}
          <div className={styles.group}>
            <button type="button" disabled={!selected} onClick={() => addTopic("child")}>＋子</button>
            <button type="button" disabled={!canStyle} onClick={() => addTopic("sibling")}>＋兄弟</button>
            <button type="button" disabled={!selected} onClick={() => selectedId && startEdit(selectedId)}>
              編集
            </button>
            <button
              type="button"
              disabled={!canStyle}
              aria-expanded={panel === "color"}
              onClick={() => setPanel(panel === "color" ? null : "color")}
            >
              色
            </button>
            <button type="button" disabled={!canStyle} onClick={deleteSelected}>削除</button>
          </div>
          <div className={styles.group}>
            <button
              type="button"
              onClick={() => {
                const mode = map.layout === "both" ? "right" : "both";
                const root = currentRoot();
                apply(root, undefined, mode);
                setView(fitView(computeLayout(root, mode)));
              }}
            >
              {map.layout === "both" ? "右だけに並べる" : "左右に広げる"}
            </button>
            <button type="button" aria-label="縮小" onClick={() => zoomAt(1 / 1.2)}>−</button>
            <button type="button" title="全体を表示" onClick={() => setView(fitView(layout))}>
              {Math.round(view.k * 100)}%
            </button>
            <button type="button" aria-label="拡大" onClick={() => zoomAt(1.2)}>＋</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TopicText({ box, x, y, fill }: { box: Box; x: number; y: number; fill: string }) {
  const { style } = box;
  return (
    <text fontFamily={FONT_FAMILY} fontSize={style.fontSize} fontWeight={style.fontWeight} fill={fill}>
      {box.lines.map((line, i) => (
        <tspan
          key={i}
          x={x + style.padX}
          y={y + style.padY + style.lineHeight * i + style.lineHeight / 2 + style.fontSize * 0.36}
        >
          {line}
        </tspan>
      ))}
    </text>
  );
}

function Topic({ box, selected, faded }: { box: Box; selected: boolean; faded: boolean }) {
  const { node, x, y, w, h, depth, color } = box;
  const filled = depth < 2;
  const radius = depth === 0 ? 14 : 8;
  const toggleX = box.side === "right" ? x + w + 10 : x - 10;
  const hidden = node.collapsed ? countDescendants(node) : 0;
  return (
    <g opacity={faded ? 0.35 : 1}>
      <g data-node={node.id}>
        {selected && (
          <rect
            data-ui
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={radius + 4}
            fill="none"
            stroke="#f0a020"
            strokeWidth={2.5}
          />
        )}
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={radius}
          fill={filled ? color : "#ffffff"}
          stroke={color}
          strokeWidth={filled ? 0 : 1.25}
        />
        <TopicText box={box} x={x} y={y} fill={filled ? "#ffffff" : "#1f2933"} />
      </g>
      {depth > 0 && node.children.length > 0 && (
        <g data-ui data-toggle={node.id} style={{ cursor: "pointer" }}>
          <title>{node.collapsed ? "開く" : "折りたたむ"}</title>
          <circle cx={toggleX} cy={y + h / 2} r={13} fill="transparent" />
          <circle
            cx={toggleX}
            cy={y + h / 2}
            r={8.5}
            fill={node.collapsed ? color : "#ffffff"}
            stroke={color}
            strokeWidth={1.25}
          />
          <text
            x={toggleX}
            y={y + h / 2 + 3.5}
            textAnchor="middle"
            fontFamily={FONT_FAMILY}
            fontSize={10}
            fontWeight={600}
            fill={node.collapsed ? "#ffffff" : color}
          >
            {node.collapsed ? hidden : "−"}
          </text>
        </g>
      )}
    </g>
  );
}

function DropMark({ box, place }: { box: Box; place: Drop["place"] }) {
  if (place === "into") {
    return (
      <rect
        data-ui
        x={box.x - 5}
        y={box.y - 5}
        width={box.w + 10}
        height={box.h + 10}
        rx={12}
        fill="#f0a020"
        fillOpacity={0.18}
        stroke="#f0a020"
        strokeWidth={2.5}
        strokeDasharray="6 4"
      />
    );
  }
  const y = place === "before" ? box.y - 5 : box.y + box.h + 5;
  return (
    <line
      data-ui
      x1={box.x}
      x2={box.x + box.w}
      y1={y}
      y2={y}
      stroke="#f0a020"
      strokeWidth={4}
      strokeLinecap="round"
    />
  );
}
