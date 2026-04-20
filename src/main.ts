import { attachInput, createInputState } from "./input";
import { judgeRect, type JudgeRank } from "./judge";
import { addEntry, loadRanking, type RankingStore } from "./ranking";
import { createEffectState, spawnEffect, spawnScoreText, updateEffects } from "./effect";
import { render } from "./render";
import { DefaultScoreParams, computeScoreDelta, createScoreState, onJudge, pruneAndSum } from "./score";
import { createUIState, getHudIconRects, getNoSpawnRects, hitTestFolder, resizeUI } from "./ui";
import { createUIOverlay } from "./uiOverlay";
import { type Rect, type Shape, type ShapeKind } from "./shape";

type GameState = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dpr: number;
  w: number;
  h: number;
  input: ReturnType<typeof createInputState>;
  shapes: Shape[];
  nextShapeId: number;
  lastRank: JudgeRank | null;
  score: ReturnType<typeof createScoreState>;
  effects: ReturnType<typeof createEffectState>;
  ui: ReturnType<typeof createUIState>;
  ranking: RankingStore;
  spawn: {
    nextAtMs: number;
    avgSelectSec: number;
  };
};

boot();

function boot() {
  const canvas = document.getElementById("game");
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas#game not found");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context not available");

  const input = createInputState();
  const detach = attachInput(canvas, input);

  const { w, h, dpr } = resizeCanvas(canvas, ctx);
  const ui = createUIState({ w, h });

  const state: GameState = {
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
  if (!(uiRoot instanceof HTMLElement)) throw new Error("#ui-root not found");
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

  // HUDアイコンホバー時のツールチップ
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

  // フォルダ: ダブルクリックでランキング表示（詳細UIは後続TODOで実装）
  canvas.addEventListener("dblclick", (ev) => {
    const p = clientToCanvas(state, ev.clientX, ev.clientY);
    const f = hitTestFolder(state.ui, p.x, p.y);
    if (f) overlay.openRanking(f.id);
  });

  // ハイスコア右クリック保存
  canvas.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    const p = clientToCanvas(state, ev.clientX, ev.clientY);
    // 右上HUD上でのみ反応
    if (p.x < state.ui.hudRect.left || p.y > state.ui.hudRect.bottom) return;
    overlay.showSaveMenu(ev.clientX, ev.clientY);
  });

  let lastNow = performance.now();
  const tick = (nowMs: number) => {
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

  // hot-reload等がない想定だが念のため
  window.addEventListener("beforeunload", () => detach());
}

function step(state: GameState, nowMs: number, _dtMs: number) {
  // スコアは常に「直近60秒合計」なので毎フレーム更新
  pruneAndSum(state.score, nowMs);
  updateEffects(state.effects, nowMs);
  state.shapes = state.shapes.filter((s) => {
    if (s.removedAtMs == null || s.removeDurationMs == null) return true;
    return nowMs - s.removedAtMs <= s.removeDurationMs;
  });

  // スポーン
  ensureMinShapes(state, nowMs, 2);
  if (nowMs >= state.spawn.nextAtMs) {
    const desired = 2;
    ensureMinShapes(state, nowMs, desired);
    state.spawn.nextAtMs = nowMs + computeSpawnIntervalMs(state.spawn.avgSelectSec);
  }

  // ドラッグ解放→判定
  const released = state.input.drag.released;
  if (released) {
    state.input.drag.released = null;
    // UI操作（フォルダ/HUD）やクリックは判定にしない
    const p = { x: released.rect.left, y: released.rect.top };
    const isOverFolder = hitTestFolder(state.ui, p.x, p.y) != null;
    const isOverHud =
      p.x >= state.ui.hudRect.left &&
      p.x <= state.ui.hudRect.right &&
      p.y >= state.ui.hudRect.top &&
      p.y <= state.ui.hudRect.bottom;
    const w = released.rect.right - released.rect.left;
    const h = released.rect.bottom - released.rect.top;
    const isClick = Math.abs(w) < 3 && Math.abs(h) < 3;
    if (isOverFolder || isOverHud || isClick) return;
    if (state.shapes.length > 0) {
      // もっとも一致度が良いshapeに対して判定
      let bestIdx = -1;
      let bestNorm = Infinity;
      for (let i = 0; i < state.shapes.length; i++) {
        const s = state.shapes[i]!;
        if (s.removedAtMs != null) continue;
        const res = judgeRect(released.rect, s.bounds);
        if (res.normError < bestNorm) {
          bestNorm = res.normError;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) {
        state.lastRank = "Miss";
        onJudge(state.score, { rank: "Miss", delta: 0, nowMs });
        return;
      }
      const target = state.shapes[bestIdx]!;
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

      // 判定結果に応じてフェードアウト→消滅
      target.removedAtMs = nowMs;
      target.removeDurationMs =
        res.rank === "Perfect" ? 220 : res.rank === "Excellent" ? 260 : res.rank === "Good" ? 300 : 340;
      if (res.rank !== "Miss") {
        state.spawn.avgSelectSec = smoothAvg(state.spawn.avgSelectSec, released.tSec, 0.12);
        // 成功で1つ消したら、次の図形は即出現させる（ラグなし）
        state.spawn.nextAtMs = nowMs;
      }
      // どんなに速く消しても、常に2つは操作可能な図形を維持する
      ensureMinShapes(state, nowMs, 2);
    } else {
      state.lastRank = "Miss";
      onJudge(state.score, { rank: "Miss", delta: 0, nowMs });
    }
  }
}

function ensureMinShapes(state: GameState, nowMs: number, minAlive: number) {
  const aliveCount = state.shapes.reduce((n, s) => n + (s.removedAtMs == null ? 1 : 0), 0);
  const need = minAlive - aliveCount;
  if (need <= 0) return;
  for (let i = 0; i < need; i++) {
    const s = spawnShape(state, nowMs);
    if (!s) return;
    state.shapes.push(s);
  }
}

function computeSpawnIntervalMs(avgSelectSec: number): number {
  // プレイヤーが速いほど出現頻度を上げる（ゆっくり: 1000ms, 速い: 450ms 目安）
  const t = clamp01((1.1 - avgSelectSec) / 0.9); // avgが0.2〜1.1あたりで0〜1
  const ms = lerp(1020, 450, t);
  return Math.round(ms);
}

function smoothAvg(prev: number, next: number, rate: number) {
  return prev + (next - prev) * clamp01(rate);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * clamp01(t);
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function spawnShape(state: GameState, nowMs: number): Shape | null {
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
    const rect: Rect = { left, top, right: left + w, bottom: top + h };
    if (noSpawn.some((r) => rectsOverlap(rect, r))) continue;
    // 図形同士が重なりにくいようにする（狭い画面では最終的に許容）
    const padding = 10;
    const inflated: Rect = { left: rect.left - padding, top: rect.top - padding, right: rect.right + padding, bottom: rect.bottom + padding };
    const strict = attempt < 60;
    if (strict && aliveShapes.some((s) => rectsOverlap(inflated, s.bounds))) continue;
    return { id: state.nextShapeId++, kind, bounds: rect, spawnAtMs: nowMs, fadeInMs: 400 };
  }
  return null;
}

function pickKind(): ShapeKind {
  const r = Math.random();
  if (r < 0.42) return "rect";
  if (r < 0.76) return "circle";
  return "star";
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function resizeCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
  const w = Math.floor(window.innerWidth * dpr);
  const h = Math.floor(window.innerHeight * dpr);
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";

  // 既定の変換をクリアしてdprベースで描画
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return { w, h, dpr };
}

function clientToCanvas(state: GameState, clientX: number, clientY: number) {
  const r = state.canvas.getBoundingClientRect();
  const x = ((clientX - r.left) / r.width) * state.canvas.width;
  const y = ((clientY - r.top) / r.height) * state.canvas.height;
  return { x, y };
}

function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

