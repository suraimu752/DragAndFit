export function createEffectState() {
  return { nextId: 1, effects: [] };
}
export function spawnEffect(state, args) {
  const durationMs = args.rank === "Perfect" ? 380 : args.rank === "Excellent" ? 320 : args.rank === "Good" ? 260 : 220;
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
export function spawnScoreText(state, args) {
  if (args.delta <= 0)
    return;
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
export function updateEffects(state, nowMs) {
  state.effects = state.effects.filter((e) => nowMs - e.createdAtMs <= e.durationMs);
}

