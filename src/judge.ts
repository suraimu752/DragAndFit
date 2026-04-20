import { rectHeight, rectWidth, Rect, Shape } from "./shape";

export type JudgeRank = "Perfect" | "Excellent" | "Good" | "Miss";

export type JudgeResult = {
  rank: JudgeRank;
  normError: number;
  accuracy: number;
};

const PERFECT_PX_TOL = 1; // 各辺±1px
const EXCELLENT_NORM = 0.075; // 全体的に判定をゆるく
const GOOD_NORM = 0.22;

export function judgeRect(input: Rect, target: Rect): JudgeResult {
  const dxLeft = Math.abs(input.left - target.left);
  const dxRight = Math.abs(input.right - target.right);
  const dyTop = Math.abs(input.top - target.top);
  const dyBottom = Math.abs(input.bottom - target.bottom);

  const error = dxLeft + dxRight + dyTop + dyBottom;
  const denom = rectWidth(target) + rectHeight(target);
  const normError = denom <= 0 ? 1 : error / denom;
  const accuracy = clamp01(1 - normError);

  let rank: JudgeRank = "Miss";
  if (
    dxLeft <= PERFECT_PX_TOL &&
    dxRight <= PERFECT_PX_TOL &&
    dyTop <= PERFECT_PX_TOL &&
    dyBottom <= PERFECT_PX_TOL
  )
    rank = "Perfect";
  else if (normError < EXCELLENT_NORM) rank = "Excellent";
  else if (normError < GOOD_NORM) rank = "Good";

  return { rank, normError, accuracy };
}

export function pickBestTarget(input: Rect, shapes: Shape[]): Shape | null {
  if (shapes.length === 0) return null;
  let best: { shape: Shape; normError: number } | null = null;
  for (const s of shapes) {
    const res = judgeRect(input, s.bounds);
    if (!best || res.normError < best.normError) best = { shape: s, normError: res.normError };
  }
  return best?.shape ?? null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

