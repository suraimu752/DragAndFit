import type { JudgeRank } from "./judge";

export type ScoreEvent = { score: number; atMs: number };

export type ScoreState = {
  events: ScoreEvent[];
  total: number;
  highScore: number;
  combo: number;
};

export type ScoreParams = {
  base: number;
  beta: number;
  speedMax: number;
  speedMin: number;
  speedIntercept: number; // speed = clamp(speedIntercept - tSec, speedMin, speedMax)
};

export const DefaultScoreParams: ScoreParams = {
  base: 1000,
  beta: 2.5,
  speedMax: 1.6,
  speedMin: 0.7,
  speedIntercept: 1.6
};

export function createScoreState(): ScoreState {
  return { events: [], total: 0, highScore: 0, combo: 1 };
}

export function computeSpeedFactor(tSec: number, p: ScoreParams): number {
  const v = p.speedIntercept - tSec;
  return clamp(v, p.speedMin, p.speedMax);
}

export function computeScoreDelta(args: {
  rank: JudgeRank;
  accuracy: number;
  tSec: number;
  combo: number;
  params: ScoreParams;
}): number {
  const { rank, accuracy, tSec, combo, params } = args;
  if (rank === "Miss") return 0;

  const speed = computeSpeedFactor(tSec, params);
  const shaped = Math.pow(clamp01(accuracy), params.beta);
  const raw = params.base * shaped * speed * combo;
  return Math.max(0, Math.round(raw));
}

export function onJudge(score: ScoreState, args: { rank: JudgeRank; delta: number; nowMs: number }) {
  if (args.rank === "Miss") score.combo = 1;
  else score.combo = Math.min(999, score.combo + 1);

  if (args.delta > 0) score.events.push({ score: args.delta, atMs: args.nowMs });
  pruneAndSum(score, args.nowMs);
}

export function pruneAndSum(score: ScoreState, nowMs: number) {
  const cutoff = nowMs - 60_000;
  while (score.events.length > 0 && score.events[0]!.atMs < cutoff) score.events.shift();
  let sum = 0;
  for (const e of score.events) sum += e.score;
  score.total = sum;
  score.highScore = Math.max(score.highScore, score.total);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

