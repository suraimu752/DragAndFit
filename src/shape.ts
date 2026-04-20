export type Rect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ShapeKind = "rect" | "circle" | "star";

export type Shape = {
  id: number;
  kind: ShapeKind;
  bounds: Rect; // ターゲット外接矩形（正規化済み）
  spawnAtMs: number;
  fadeInMs: number;
  removedAtMs?: number;
  removeDurationMs?: number;
};

export function rectWidth(r: Rect): number {
  return Math.max(0, r.right - r.left);
}

export function rectHeight(r: Rect): number {
  return Math.max(0, r.bottom - r.top);
}

export function normalizeRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  return { left, top, right, bottom };
}

