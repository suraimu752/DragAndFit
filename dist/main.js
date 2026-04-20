import { attachInput, createInputState } from "./input.js";
import { judgeRect } from "./judge.js";
import { addEntry, loadRanking } from "./ranking.js";
import { createEffectState, spawnEffect, spawnScoreText, updateEffects } from "./effect.js";
import { render } from "./render.js";
import { DefaultScoreParams, computeScoreDelta, createScoreState, onJudge, pruneAndSum } from "./score.js";
import { createUIState, getHudIconRects, getNoSpawnRects, hitTestFolder, resizeUI } from "./ui.js";
import { createUIOverlay } from "./uiOverlay.js";
boot();
function boot() {
  const canvas = document.getElementById("game");
  if (!(canvas instanceof HTMLCanvasElement))
    throw new Error("canvas#game not found");
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw new Error("2d context not available");
  const input = createInputState();
  const detach = attachInput(canvas, input);
  const { w, h, dpr } = resizeCanvas(canvas, ctx);
  const ui = createUIState({ w, h });
  const state = {
    canvas,
    ctx,
    dpr,
    w,
    h,
    input,
    shapes: [],
    nextShapeId: 1,
    lastRank: null,
    score: createScoreState(),
    effects: createEffectState(),
    ui,
    ranking: loadRanking(),
    spawn: { nextAtMs: performance.now(), avgSelectSec: 0.9 }
  };
  const uiRoot = document.getElementById("ui-root");
  if (!(uiRoot instanceof HTMLElement))
    throw new Error("#ui-root not found");
  const overlay = createUIOverlay({
    root: uiRoot,
    getRanking: () => state.ranking,
    onSaveHighScore: (name) => {
      addEntry(state.ranking, { name, score: state.score.highScore, atMs: Date.now(), mode: "default" });
      overlay.refresh();
    }
  });
  window.addEventListener("resize", () => {
    const r = resizeCanvas(canvas, ctx);
    state.w = r.w;
    state.h = r.h;
    state.dpr = r.dpr;
    resizeUI(state.ui, { w: r.w, h: r.h });
  });

  canvas.addEventListener("pointermove", (ev) => {
    const pCanvas = clientToCanvas(state, ev.clientX, ev.clientY);
    const icons = getHudIconRects(state.w);
    const overClock = pointInRect(pCanvas.x, pCanvas.y, icons.clock60);
    const overSave = pointInRect(pCanvas.x, pCanvas.y, icons.rightClickSave);
    if (overClock) {
      overlay.showTooltip({ text: "スコアは直近60秒間の合計です", clientX: ev.clientX, clientY: ev.clientY });
    } else if (overSave) {
      overlay.showTooltip({ text: "HIGHは右クリックで保存できます", clientX: ev.clientX, clientY: ev.clientY });
    } else {
      overlay.hideTooltip();
    }
  });
  canvas.addEventListener("pointerleave", () => overlay.hideTooltip());
  canvas.addEventListener("dblclick", (ev) => {
    const p = clientToCanvas(state, ev.clientX, ev.clientY);
    const f = hitTestFolder(state.ui, p.x, p.y);
    if (f)
      overlay.openRanking(f.id);
  });
  canvas.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    const p = clientToCanvas(state, ev.clientX, ev.clientY);
    if (p.x < state.ui.hudRect.left || p.y > state.ui.hudRect.bottom)
      return;
    overlay.showSaveMenu(ev.clientX, ev.clientY);
  });
  let lastNow = performance.now();
  const tick = (nowMs) => {
    const dtMs = nowMs - lastNow;
    lastNow = nowMs;
    step(state, nowMs, dtMs);
    render({
      ctx: state.ctx,
      w: state.w,
      h: state.h,
      nowMs,
      shapes: state.shapes,
      input: state.input,
      lastRank: state.lastRank,
      score: state.score,
      effects: state.effects,
      ui: state.ui
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.addEventListener("beforeunload", () => detach());
}
function step(state, nowMs, _dtMs) {
  pruneAndSum(state.score, nowMs);
  updateEffects(state.effects, nowMs);
  state.shapes = state.shapes.filter((s) => {
    if (s.removedAtMs == null || s.removeDurationMs == null)
      return true;
    return nowMs - s.removedAtMs <= s.removeDurationMs;
  });
  ensureMinShapes(state, nowMs, 2);
  if (nowMs >= state.spawn.nextAtMs) {
    const desired = 2;
    ensureMinShapes(state, nowMs, desired);
    state.spawn.nextAtMs = nowMs + computeSpawnIntervalMs(state.spawn.avgSelectSec);
  }
  const released = state.input.drag.released;
  if (released) {
    state.input.drag.released = null;
    const p = { x: released.rect.left, y: released.rect.top };
    const isOverFolder = hitTestFolder(state.ui, p.x, p.y) != null;
    const isOverHud = p.x >= state.ui.hudRect.left && p.x <= state.ui.hudRect.right && p.y >= state.ui.hudRect.top && p.y <= state.ui.hudRect.bottom;
    const w = released.rect.right - released.rect.left;
    const h = released.rect.bottom - released.rect.top;
    const isClick = Math.abs(w) < 3 && Math.abs(h) < 3;
    if (isOverFolder || isOverHud || isClick)
      return;
    if (state.shapes.length > 0) {
      let bestIdx = 0;
      let bestNorm = Infinity;
      for (let i = 0; i < state.shapes.length; i++) {
        const s = state.shapes[i];
        const res = judgeRect(released.rect, s.bounds);
        if (res.normError < bestNorm) {
          bestNorm = res.normError;
          bestIdx = i;
        }
      }
      const target = state.shapes[bestIdx];
      const res = judgeRect(released.rect, target.bounds);
      state.lastRank = res.rank;
      const delta = computeScoreDelta({
        rank: res.rank,
        accuracy: res.accuracy,
        tSec: released.tSec,
        combo: state.score.combo,
        params: DefaultScoreParams
      });
      onJudge(state.score, { rank: res.rank, delta, nowMs });
      const cx = (target.bounds.left + target.bounds.right) / 2;
      const cy = (target.bounds.top + target.bounds.bottom) / 2;
      spawnEffect(state.effects, { x: cx, y: cy, nowMs, rank: res.rank });
      spawnScoreText(state.effects, { x: cx, y: cy, nowMs, rank: res.rank, delta });
      target.removedAtMs = nowMs;
      target.removeDurationMs = res.rank === "Perfect" ? 220 : res.rank === "Excellent" ? 260 : res.rank === "Good" ? 300 : 340;
      if (res.rank !== "Miss")
        state.spawn.avgSelectSec = smoothAvg(state.spawn.avgSelectSec, released.tSec, 0.12);
      ensureMinShapes(state, nowMs, 2);
    } else {
      state.lastRank = "Miss";
      onJudge(state.score, { rank: "Miss", delta: 0, nowMs });
    }
  }
}
function ensureMinShapes(state, nowMs, minAlive) {
  const aliveCount = state.shapes.reduce((n, s) => n + (s.removedAtMs == null ? 1 : 0), 0);
  const need = minAlive - aliveCount;
  if (need <= 0)
    return;
  for (let i = 0; i < need; i++) {
    const s = spawnShape(state, nowMs);
    if (!s)
      return;
    state.shapes.push(s);
  }
}
function computeSpawnIntervalMs(avgSelectSec) {
  const t = clamp01((1.1 - avgSelectSec) / 0.9);
  const ms = lerp(1020, 450, t);
  return Math.round(ms);
}
function smoothAvg(prev, next, rate) {
  return prev + (next - prev) * clamp01(rate);
}
function lerp(a, b, t) {
  return a + (b - a) * clamp01(t);
}
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function spawnShape(state, nowMs) {
  const margin = 16;
  const noSpawn = getNoSpawnRects(state.ui, 14);
  const aliveShapes = state.shapes.filter((s) => s.removedAtMs == null);
  const kind = pickKind();
  const size = randRange(86, 190);
  const w = kind === "circle" ? size : randRange(size * 0.75, size * 1.2);
  const h = kind === "circle" ? size : randRange(size * 0.75, size * 1.2);
  for (let attempt = 0; attempt < 80; attempt++) {
    const left = randRange(margin, state.w - margin - w);
    const top = randRange(margin, state.h - margin - h);
    const rect = { left, top, right: left + w, bottom: top + h };
    if (noSpawn.some((r) => rectsOverlap(rect, r)))
      continue;
    const padding = 10;
    const inflated = { left: rect.left - padding, top: rect.top - padding, right: rect.right + padding, bottom: rect.bottom + padding };
    const strict = attempt < 60;
    if (strict && aliveShapes.some((s) => rectsOverlap(inflated, s.bounds)))
      continue;
    return { id: state.nextShapeId++, kind, bounds: rect, spawnAtMs: nowMs, fadeInMs: 400 };
  }
  return null;
}
function pickKind() {
  const r = Math.random();
  if (r < 0.42)
    return "rect";
  if (r < 0.76)
    return "circle";
  return "star";
}
function rectsOverlap(a, b) {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}
function randRange(min, max) {
  return min + Math.random() * (max - min);
}
function resizeCanvas(canvas, ctx) {
  const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
  const w = Math.floor(window.innerWidth * dpr);
  const h = Math.floor(window.innerHeight * dpr);
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return { w, h, dpr };
}
function clientToCanvas(state, clientX, clientY) {
  const r = state.canvas.getBoundingClientRect();
  const x = (clientX - r.left) / r.width * state.canvas.width;
  const y = (clientY - r.top) / r.height * state.canvas.height;
  return { x, y };
}

function pointInRect(x, y, r) {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

