import { rectHeight, rectWidth } from "./shape.js";
export function judgeRect(input, target) {
  const dxLeft = Math.abs(input.left - target.left);
  const dxRight = Math.abs(input.right - target.right);
  const dyTop = Math.abs(input.top - target.top);
  const dyBottom = Math.abs(input.bottom - target.bottom);
  const error = dxLeft + dxRight + dyTop + dyBottom;
  const denom = rectWidth(target) + rectHeight(target);
  const normError = denom <= 0 ? 1 : error / denom;
  const accuracy = clamp01(1 - normError);
  let rank = "Miss";
  if (dxLeft <= 1 && dxRight <= 1 && dyTop <= 1 && dyBottom <= 1)
    rank = "Perfect";
  else if (normError < 0.075)
    rank = "Excellent";
  else if (normError < 0.22)
    rank = "Good";
  return { rank, normError, accuracy };
}
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

