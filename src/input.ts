import { normalizeRect, Rect } from "./shape";

export type DragState = {
  isDown: boolean;
  start: { x: number; y: number } | null;
  now: { x: number; y: number } | null;
  rect: Rect | null;
  downAtMs: number | null;
  released: { rect: Rect; tSec: number } | null;
};

export type InputState = {
  drag: DragState;
  pointer: { x: number; y: number };
};

export function createInputState(): InputState {
  return {
    pointer: { x: 0, y: 0 },
    drag: {
      isDown: false,
      start: null,
      now: null,
      rect: null,
      downAtMs: null,
      released: null
    }
  };
}

export function attachInput(canvas: HTMLCanvasElement, input: InputState): () => void {
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    canvas.setPointerCapture(ev.pointerId);
    const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
    input.pointer = p;
    input.drag.isDown = true;
    input.drag.start = p;
    input.drag.now = p;
    input.drag.rect = { left: p.x, right: p.x, top: p.y, bottom: p.y };
    input.drag.downAtMs = performance.now();
    input.drag.released = null;
  };

  const onPointerMove = (ev: PointerEvent) => {
    const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
    input.pointer = p;
    if (!input.drag.isDown || !input.drag.start) return;
    input.drag.now = p;
    input.drag.rect = normalizeRect(input.drag.start, p);
  };

  const onPointerUp = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    if (!input.drag.isDown || !input.drag.start || !input.drag.now || !input.drag.rect) {
      resetDrag(input.drag);
      return;
    }
    const upAtMs = performance.now();
    const downAtMs = input.drag.downAtMs ?? upAtMs;
    const tSec = Math.max(0, (upAtMs - downAtMs) / 1000);
    input.drag.released = { rect: input.drag.rect, tSec };
    resetDrag(input.drag);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
  };
}

function resetDrag(drag: DragState) {
  drag.isDown = false;
  drag.start = null;
  drag.now = null;
  drag.rect = null;
  drag.downAtMs = null;
}

function clientToCanvas(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
  const r = canvas.getBoundingClientRect();
  const x = ((clientX - r.left) / r.width) * canvas.width;
  const y = ((clientY - r.top) / r.height) * canvas.height;
  return { x, y };
}

