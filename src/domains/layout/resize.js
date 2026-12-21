import { getRoot } from "../../app/dom.js";
import { clamp } from "../../shared/util.js";

export const MIN_W = 260;
export const MAX_W = 520;
export const EDITOR_MIN = 240;
export const SMALL_MAX = 768;
export const COLUMN_MAX = 820;
export const sizes = { outline: 260, tasks: 260 };

export function startResize(ctx, event) {
  const { handle } = ctx;
  if (event.button !== 0 || ctx.pointerId !== null) return;
  event.preventDefault();
  ctx.pointerId = event.pointerId;
  ctx.startX = event.clientX;
  const root = getRoot();
  const vw = root.clientWidth;
  const current = ctx.widthFor();
  ctx.startW =
    vw <= SMALL_MAX
      ? Math.min(current, Math.max(MIN_W, Math.min(MAX_W, vw - 48)))
      : current;
  try {
    handle.setPointerCapture(ctx.pointerId);
  } catch {}
  root.classList.add("resizing");
  handle.classList.add("active");
}

export function moveResize(ctx, event) {
  if (ctx.pointerId === null || event.pointerId !== ctx.pointerId) return;
  const delta =
    ctx.side === "outline"
      ? event.clientX - ctx.startX
      : ctx.startX - event.clientX;
  ctx.setWidth(clamp(Math.round(ctx.startW + delta), MIN_W, ctx.maxWidth()));
  ctx.applyLayout();
}

export function finishResize(ctx, event) {
  if (ctx.pointerId === null || event.pointerId !== ctx.pointerId) return;
  try {
    ctx.handle.releasePointerCapture(ctx.pointerId);
  } catch {}
  ctx.pointerId = null;
  getRoot().classList.remove("resizing");
  ctx.handle.classList.remove("active");
}

export function keydownResize(ctx, event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  let delta = 0;
  if (ctx.side === "outline") {
    if (event.key === "ArrowRight") delta = 16;
    else if (event.key === "ArrowLeft") delta = -16;
  } else if (event.key === "ArrowLeft") delta = 16;
  else if (event.key === "ArrowRight") delta = -16;
  if (!delta) return;
  event.preventDefault();
  const next = clamp(ctx.widthFor() + delta, MIN_W, ctx.maxWidth());
  if (next !== ctx.widthFor()) {
    ctx.setWidth(next);
    ctx.applyLayout();
  }
}
