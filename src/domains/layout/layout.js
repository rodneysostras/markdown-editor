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

const outlineNav = document.getElementById("outline");
const outlineToggle = document.getElementById("outline-toggle");
const tasksNav = document.getElementById("tasks");
const tasksToggle = document.getElementById("tasks-toggle");
const outlineResize = document.getElementById("outline-resize");
const tasksResize = document.getElementById("tasks-resize");

function widthFor(side) {
  return side === "outline" ? sizes.outline : sizes.tasks;
}

function setWidthFor(side, value) {
  if (side === "outline") sizes.outline = value;
  else sizes.tasks = value;
}

export function maxWidthFor(side) {
  const vw = window.innerWidth;
  if (vw <= SMALL_MAX) return Math.max(MIN_W, Math.min(MAX_W, vw - 48));
  const otherOpen =
    side === "outline"
      ? tasksNav.classList.contains("open")
      : outlineNav.classList.contains("open");
  return Math.min(
    MAX_W,
    Math.max(MIN_W, vw - (otherOpen ? MIN_W : 0) - EDITOR_MIN),
  );
}

export function applyLayout(priority = null) {
  sizes.outline = clamp(Math.round(sizes.outline), MIN_W, MAX_W);
  sizes.tasks = clamp(Math.round(sizes.tasks), MIN_W, MAX_W);
  const vw = window.innerWidth;
  const outlineOpen = outlineNav.classList.contains("open");
  const tasksOpen = tasksNav.classList.contains("open");
  const body = document.body;
  if (vw <= SMALL_MAX) {
    body.dataset.layout = "overlay";
  } else {
    if (
      outlineOpen &&
      tasksOpen &&
      sizes.outline + sizes.tasks > vw - EDITOR_MIN
    ) {
      let excess = sizes.outline + sizes.tasks - (vw - EDITOR_MIN);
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
    const openWidths = [
      outlineOpen ? sizes.outline : null,
      tasksOpen ? sizes.tasks : null,
    ].filter((value) => value !== null);
    const centered =
      openWidths.length === 0 ||
      (vw - COLUMN_MAX) / 2 >= Math.max(...openWidths);
    body.dataset.layout = centered ? "gutter" : "push";
  }
  document.documentElement.style.setProperty(
    "--outline-w",
    `${sizes.outline}px`,
  );
  document.documentElement.style.setProperty("--tasks-w", `${sizes.tasks}px`);
  outlineResize.setAttribute("aria-valuenow", String(sizes.outline));
  tasksResize.setAttribute("aria-valuenow", String(sizes.tasks));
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
  handle.addEventListener("pointerdown", (event) => startResize(ctx, event));
  handle.addEventListener("pointermove", (event) => moveResize(ctx, event));
  const finish = (event) => finishResize(ctx, event);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
  handle.addEventListener("lostpointercapture", finish);
  handle.addEventListener("dblclick", () => {
    setWidthFor(side, MIN_W);
    applyLayout(side);
  });
  handle.addEventListener("keydown", (event) => keydownResize(ctx, event));
}

export function initLayout() {
  window.addEventListener("resize", () => applyLayout());
}

export function focusHeaderToggle(preferred) {
  const fallback = preferred === outlineToggle ? tasksToggle : outlineToggle;
  const visible = (el) => getComputedStyle(el).display !== "none";
  if (visible(preferred)) preferred.focus();
  else if (visible(fallback)) fallback.focus();
}
