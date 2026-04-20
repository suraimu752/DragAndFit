import type { JudgeRank } from "./judge";

export type EffectKind = "ring" | "scoreText";

export type Effect = {
  id: number;
  kind: EffectKind;
  x: number;
  y: number;
  createdAtMs: number;
  durationMs: number;
  rank: JudgeRank;
  text?: string;
};

export type EffectState = {
  nextId: number;
  effects: Effect[];
};

export function createEffectState(): EffectState {
  return { nextId: 1, effects: [] };
}

export function spawnEffect(state: EffectState, args: { x: number; y: number; nowMs: number; rank: JudgeRank }) {
  const durationMs =
    args.rank === "Perfect" ? 380 : args.rank === "Excellent" ? 320 : args.rank === "Good" ? 260 : 220;
  state.effects.push({
    id: state.nextId++,
    kind: "ring",
    x: args.x,
    y: args.y,
    createdAtMs: args.nowMs,
    durationMs,
    rank: args.rank
  });
}

export function spawnScoreText(
  state: EffectState,
  args: { x: number; y: number; nowMs: number; rank: JudgeRank; delta: number }
) {
  if (args.delta <= 0) return;
  const bangs = args.rank === "Perfect" ? "!!" : args.rank === "Excellent" ? "!" : "";
  const text = `+${args.delta.toLocaleString()}${bangs}`;
  state.effects.push({
    id: state.nextId++,
    kind: "scoreText",
    x: args.x,
    y: args.y,
    createdAtMs: args.nowMs,
    durationMs: 520,
    rank: args.rank,
    text
  });
}

export function updateEffects(state: EffectState, nowMs: number) {
  state.effects = state.effects.filter((e) => nowMs - e.createdAtMs <= e.durationMs);
}

