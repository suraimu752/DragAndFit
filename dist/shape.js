export function rectWidth(r) {
  return Math.max(0, r.right - r.left);
}
export function rectHeight(r) {
  return Math.max(0, r.bottom - r.top);
}
export function normalizeRect(a, b) {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  return { left, top, right, bottom };
}

