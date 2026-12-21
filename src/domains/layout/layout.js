import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { clamp } from "../../shared/util.js";
import { fitHeader } from "./header.js";
import {
  COLUMN_MAX,
  EDITOR_MIN,
  finishResize,
  keydownResize,
  MAX_W,
  MIN_W,
  moveResize,
  SMALL_MAX,
  sizes,
  startResize,
} from "./resize.js";

export {
  fitHeader,
  measureDocCount,
  measureHeaderParts,
  updateDocCount,
} from "./header.js";

function widthFor(side) {
  return side === "outline" ? sizes.outline : sizes.tasks;
}

function setWidthFor(side, value) {
  if (side === "outline") sizes.outline = value;
  else sizes.tasks = value;
}

export function maxWidthFor(side) {
  const vw = getRoot().clientWidth;
  if (vw <= SMALL_MAX) return Math.max(MIN_W, Math.min(MAX_W, vw - 48));
  const otherOpen =
    side === "outline"
      ? byId("tasks").classList.contains("open")
      : byId("outline").classList.contains("open");
  return Math.min(
    MAX_W,
    Math.max(MIN_W, vw - (otherOpen ? MIN_W : 0) - EDITOR_MIN),
  );
}

function shrinkOpenSides(excess, priority) {
  const order =
    priority === "outline" ? ["tasks", "outline"] : ["outline", "tasks"];
  for (const side of order) {
    if (excess <= 0) break;
    if (side === "outline") {
      const cut = Math.min(sizes.outline - MIN_W, excess);
      sizes.outline -= cut;
      excess -= cut;
    } else {
      const cut = Math.min(sizes.tasks - MIN_W, excess);
      sizes.tasks -= cut;
      excess -= cut;
    }
  }
}

function applyWidthVars(root) {
  const target = root === document.body ? document.documentElement : root;
  target.style.setProperty("--outline-w", `${sizes.outline}px`);
  target.style.setProperty("--tasks-w", `${sizes.tasks}px`);
}

export function applyLayout(priority = null) {
  sizes.outline = clamp(Math.round(sizes.outline), MIN_W, MAX_W);
  sizes.tasks = clamp(Math.round(sizes.tasks), MIN_W, MAX_W);
  const root = getRoot();
  const vw = root.clientWidth;
  const outlineOpen = byId("outline").classList.contains("open");
  const tasksOpen = byId("tasks").classList.contains("open");
  if (vw <= SMALL_MAX) {
    root.dataset.layout = "overlay";
  } else {
    if (
      outlineOpen &&
      tasksOpen &&
      sizes.outline + sizes.tasks > vw - EDITOR_MIN
    ) {
      shrinkOpenSides(
        sizes.outline + sizes.tasks - (vw - EDITOR_MIN),
        priority,
      );
    }
    const openWidths = [
      outlineOpen ? sizes.outline : null,
      tasksOpen ? sizes.tasks : null,
    ].filter((value) => value !== null);
    const centered =
      openWidths.length === 0 ||
      (vw - COLUMN_MAX) / 2 >= Math.max(...openWidths);
    root.dataset.layout = centered ? "gutter" : "push";
  }
  applyWidthVars(root);
  byId("outline-resize").setAttribute("aria-valuenow", String(sizes.outline));
  byId("tasks-resize").setAttribute("aria-valuenow", String(sizes.tasks));
  fitHeader();
}

export function attachResize(handle, side) {
  const ctx = {
    handle,
    side,
    pointerId: null,
    startX: 0,
    startW: 0,
    widthFor: () => widthFor(side),
    setWidth: (value) => setWidthFor(side, value),
    maxWidth: () => maxWidthFor(side),
    applyLayout: () => applyLayout(side),
  };
  listen(handle, "pointerdown", (event) => startResize(ctx, event));
  listen(handle, "pointermove", (event) => moveResize(ctx, event));
  const finish = (event) => finishResize(ctx, event);
  listen(handle, "pointerup", finish);
  listen(handle, "pointercancel", finish);
  listen(handle, "lostpointercapture", finish);
  listen(handle, "dblclick", () => {
    setWidthFor(side, MIN_W);
    applyLayout(side);
  });
  listen(handle, "keydown", (event) => keydownResize(ctx, event));
}

export function initLayout() {
  listen(window, "resize", () => applyLayout());
}

export function focusHeaderToggle(preferred) {
  const outlineToggle = byId("outline-toggle");
  const tasksToggle = byId("tasks-toggle");
  const fallback = preferred === outlineToggle ? tasksToggle : outlineToggle;
  const visible = (el) => getComputedStyle(el).display !== "none";
  if (visible(preferred)) preferred.focus();
  else if (visible(fallback)) fallback.focus();
}
