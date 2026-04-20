import type { InputState } from "./input";
import type { JudgeRank } from "./judge";
import { rectHeight, rectWidth, type Rect, type Shape } from "./shape";
import type { EffectState } from "./effect";
import type { ScoreState } from "./score";
import type { UIState } from "./ui";

export type RenderArgs = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  nowMs: number;
  shapes: Shape[];
  input: InputState;
  lastRank: JudgeRank | null;
  score: ScoreState;
  effects: EffectState;
  ui: UIState;
};

export function render(args: RenderArgs) {
  const { ctx, w, h } = args;
  ctx.clearRect(0, 0, w, h);
  drawBackground(ctx, w, h);

  for (const s of args.shapes) drawShape(ctx, s, args.nowMs);

  if (args.input.drag.rect) drawDragRect(ctx, args.input.drag.rect);

  drawEffects(ctx, args.effects, args.nowMs);
  drawHud(ctx, args);
  drawFolders(ctx, args.ui);
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#0b0f17");
  g.addColorStop(1, "#101a2a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function alphaFade(nowMs: number, spawnAtMs: number, fadeInMs: number) {
  if (fadeInMs <= 0) return 1;
  const t = (nowMs - spawnAtMs) / fadeInMs;
  return clamp01(t);
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, nowMs: number) {
  const aIn = alphaFade(nowMs, s.spawnAtMs, s.fadeInMs);
  const aOut =
    s.removedAtMs != null && s.removeDurationMs != null && s.removeDurationMs > 0
      ? 1 - clamp01((nowMs - s.removedAtMs) / s.removeDurationMs)
      : 1;
  const a = aIn * aOut;
  ctx.save();
  ctx.globalAlpha = a;

  const stroke = "#7aa9ff";
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;

  if (s.kind === "rect") {
    strokeRect(ctx, s.bounds);
  } else if (s.kind === "circle") {
    const cx = (s.bounds.left + s.bounds.right) / 2;
    const cy = (s.bounds.top + s.bounds.bottom) / 2;
    const r = Math.min(rectWidth(s.bounds), rectHeight(s.bounds)) / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    drawStarInRect(ctx, s.bounds);
  }
  ctx.restore();
}

function drawStarInRect(ctx: CanvasRenderingContext2D, r: Rect) {
  const cx = (r.left + r.right) / 2;
  const cy = (r.top + r.bottom) / 2;
  // 判定は外接矩形基準なので、星も外接矩形いっぱいにフィットさせる
  const outer = Math.min(rectWidth(r), rectHeight(r)) * 0.5 - 2;
  const inner = outer * 0.45;

  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = (-Math.PI / 2) + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outer : inner;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
}

function strokeRect(ctx: CanvasRenderingContext2D, r: Rect) {
  ctx.strokeRect(r.left, r.top, rectWidth(r), rectHeight(r));
}

function drawDragRect(ctx: CanvasRenderingContext2D, r: Rect) {
  ctx.save();
  ctx.strokeStyle = "rgba(231, 238, 252, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  strokeRect(ctx, r);
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, args: RenderArgs) {
  const pad = 14;
  const x = args.w - pad;
  const y = pad;

  ctx.save();
  ctx.textAlign = "right";
  ctx.textBaseline = "top";

  // 右端にアイコン領域を確保し、数値はその左に寄せる（0のときの不自然な空白対策）
  const iconsW = 64;
  const gap = 10;
  const textRight = x - iconsW - gap;
  const iconLeft = x - iconsW;

  ctx.font = "800 28px system-ui, Segoe UI, sans-serif";
  ctx.fillStyle = "rgba(231, 238, 252, 0.95)";
  ctx.fillText(`${args.score.total.toLocaleString()}`, textRight, y + 10);

  ctx.font = "600 13px system-ui, Segoe UI, sans-serif";
  ctx.fillStyle = "rgba(231, 238, 252, 0.78)";
  ctx.fillText(`HIGH ${args.score.highScore.toLocaleString()}`, textRight, y + 46);
  ctx.fillText(`COMBO x${args.score.combo}`, textRight, y + 64);

  // テキストは増やさず、意味はアイコンで示す
  // - 左上の時計: 直近60秒合計スコア
  // - 右クリックマウス＋保存: HIGHは右クリックで保存可能
  drawClock60Icon(ctx, iconLeft, y + 6);
  drawRightClickSaveIcon(ctx, iconLeft + 26, y + 42);

  if (args.lastRank) {
    ctx.font = "700 14px system-ui, Segoe UI, sans-serif";
    ctx.fillStyle = rankColor(args.lastRank);
    ctx.fillText(args.lastRank.toUpperCase(), textRight, y + 86);
  }

  ctx.restore();
}

function drawClock60Icon(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const r = 9;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "rgba(231, 238, 252, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.stroke();

  // 60秒の「循環」っぽさを出すアクセント（薄い弧）
  ctx.strokeStyle = "rgba(122, 169, 255, 0.65)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(r, r, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.25);
  ctx.stroke();

  // 針
  ctx.strokeStyle = "rgba(231, 238, 252, 0.75)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(r, r);
  ctx.lineTo(r, r - 5.2);
  ctx.moveTo(r, r);
  ctx.lineTo(r + 4.2, r + 2.1);
  ctx.stroke();
  ctx.restore();
}

function drawRightClickSaveIcon(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);

  // マウス（右ボタン強調）
  ctx.strokeStyle = "rgba(231, 238, 252, 0.55)";
  ctx.lineWidth = 1.6;
  roundedRectStroke(ctx, 0, 0, 16, 22, 7);
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(8, 9);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 240, 170, 0.20)";
  ctx.fillRect(8, 1, 7, 8);

  // 保存（フロッピーディスク）
  ctx.translate(20, 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(231, 238, 252, 0.62)";
  ctx.fillStyle = "rgba(231, 238, 252, 0.06)";
  roundedRectFillStroke(ctx, 0, 0, 18, 18, 4);
  // シャッター部
  ctx.fillStyle = "rgba(122, 169, 255, 0.20)";
  ctx.fillRect(3, 3, 12, 6);
  ctx.strokeStyle = "rgba(231, 238, 252, 0.55)";
  ctx.strokeRect(3, 3, 12, 6);
  // ラベル部
  ctx.fillStyle = "rgba(231, 238, 252, 0.08)";
  ctx.fillRect(4, 11, 10, 5);
  ctx.strokeStyle = "rgba(231, 238, 252, 0.45)";
  ctx.strokeRect(4, 11, 10, 5);

  ctx.restore();
}

function roundedRectFillStroke(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function roundedRectStroke(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.stroke();
}

function rankColor(rank: JudgeRank) {
  if (rank === "Perfect") return "rgba(255, 240, 170, 0.95)";
  if (rank === "Excellent") return "rgba(160, 220, 255, 0.95)";
  if (rank === "Good") return "rgba(170, 255, 190, 0.92)";
  return "rgba(255, 170, 170, 0.92)";
}

function drawEffects(ctx: CanvasRenderingContext2D, effects: EffectState, nowMs: number) {
  for (const e of effects.effects) {
    const t = clamp01((nowMs - e.createdAtMs) / e.durationMs);
    const a = 1 - t;
    ctx.save();
    ctx.globalAlpha = a;
    const col = rankColor(e.rank);

    if (e.kind === "scoreText") {
      const rise = 18 + t * 26;
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = col;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = e.rank === "Perfect" ? "900 20px system-ui, Segoe UI, sans-serif" : "800 18px system-ui, Segoe UI, sans-serif";
      const text = e.text ?? "";
      ctx.fillText(text, e.x, e.y - rise);
      ctx.restore();
      continue;
    }

    const r = e.rank === "Perfect" ? 54 : e.rank === "Excellent" ? 42 : e.rank === "Good" ? 32 : 26;

    if (e.rank === "Perfect") {
      ctx.shadowColor = col;
      ctx.shadowBlur = 22;
      ctx.fillStyle = "rgba(255, 240, 170, 0.10)";
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * (0.55 + t * 0.95), 0, Math.PI * 2);
      ctx.fill();
    } else if (e.rank === "Excellent") {
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
    } else if (e.rank === "Good") {
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
    } else {
      ctx.shadowColor = col;
      ctx.shadowBlur = 6;
    }

    ctx.strokeStyle = col;
    ctx.lineWidth = e.rank === "Perfect" ? 5 : e.rank === "Excellent" ? 4 : 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * (0.5 + t * 0.9), 0, Math.PI * 2);
    ctx.stroke();

    if (e.rank === "Miss") {
      const k = r * (0.35 + t * 0.25);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(e.x - k, e.y - k);
      ctx.lineTo(e.x + k, e.y + k);
      ctx.moveTo(e.x + k, e.y - k);
      ctx.lineTo(e.x - k, e.y + k);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawFolders(ctx: CanvasRenderingContext2D, ui: UIState) {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "600 13px system-ui, Segoe UI, sans-serif";

  for (const f of ui.folders) {
    ctx.fillStyle = "rgba(231, 238, 252, 0.85)";
    ctx.fillText(f.label, f.rect.left + 34, f.rect.top + 8);
    ctx.strokeStyle = "rgba(231, 238, 252, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(f.rect.left, f.rect.top, rectWidth(f.rect), rectHeight(f.rect));

    ctx.fillStyle = "rgba(255, 205, 88, 0.95)";
    ctx.fillRect(f.rect.left + 8, f.rect.top + 10, 18, 12);
    ctx.fillStyle = "rgba(255, 222, 140, 0.95)";
    ctx.fillRect(f.rect.left + 8, f.rect.top + 8, 10, 6);
  }
  ctx.restore();
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

