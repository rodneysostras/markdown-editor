import { byId, getRoot } from "../../app/dom.js";
import { state } from "../../app/state.js";
import { sizes } from "./resize.js";

let docCountWidth = 0;
let copyWidth = 0;
let shareButtonWidth = 28;
let docsLinkWidth = 28;
let outlineToggleWidth = 28;
let tasksToggleWidth = 28;

export function measureHeaderParts() {
  const copyButtonEl = byId("copy");
  const outlineToggle = byId("outline-toggle");
  const tasksToggle = byId("tasks-toggle");
  const shareButtonEl = byId("share");
  const docsLinkEl = byId("docs-link");
  if (
    getComputedStyle(copyButtonEl).display !== "none" &&
    copyButtonEl.textContent === "Copiar markdown"
  ) {
    copyWidth = copyButtonEl.getBoundingClientRect().width;
  }
  if (getComputedStyle(outlineToggle).display !== "none") {
    outlineToggleWidth = outlineToggle.getBoundingClientRect().width;
  }
  if (getComputedStyle(tasksToggle).display !== "none") {
    tasksToggleWidth = tasksToggle.getBoundingClientRect().width;
  }
  if (getComputedStyle(shareButtonEl).display !== "none") {
    shareButtonWidth = shareButtonEl.getBoundingClientRect().width;
  }
  if (getComputedStyle(docsLinkEl).display !== "none") {
    docsLinkWidth = docsLinkEl.getBoundingClientRect().width;
  }
}

export function measureDocCount() {
  const docCount = byId("doc-count");
  docCount.style.display = "flex";
  docCountWidth = docCount.getBoundingClientRect().width;
}

function headerWidthFor(vw, outlineOpen, tasksOpen) {
  return Math.max(
    0,
    vw -
      (outlineOpen ? Math.min(sizes.outline, vw - 48) : 0) -
      (tasksOpen ? Math.min(sizes.tasks, vw - 48) : 0),
  );
}

function updateToggleClasses(headerWidth, outlineOpen, tasksOpen) {
  const topbar = byId("topbar");
  const compact = headerWidth < 300;
  topbar.classList.toggle("compact", compact);
  let onlyOutline = false;
  let onlyTasks = false;
  if (headerWidth === 0) {
    onlyOutline = true;
    onlyTasks = true;
  } else if (headerWidth < 68) {
    if (outlineOpen && !tasksOpen) onlyOutline = true;
    else onlyTasks = true;
  }
  topbar.classList.toggle("only-outline-toggle", onlyOutline);
  topbar.classList.toggle("only-tasks-toggle", onlyTasks);
  return compact;
}

function compactShareRowWidth() {
  return (
    8 +
    4 +
    outlineToggleWidth +
    shareButtonWidth +
    8 +
    docsLinkWidth +
    8 +
    tasksToggleWidth
  );
}

function updateActionVisibility(vw, headerWidth, compact) {
  const copyButtonEl = byId("copy");
  const docCount = byId("doc-count");
  const shareButtonEl = byId("share");
  const docsLinkEl = byId("docs-link");
  const shareMinWidth = compact ? compactShareRowWidth() : 0;
  const showShare = !compact || headerWidth >= shareMinWidth;
  shareButtonEl.style.display = showShare ? "" : "none";
  docsLinkEl.style.display = showShare ? "" : "none";
  const minWidth =
    52 +
    160 +
    8 +
    docCountWidth +
    8 +
    copyWidth +
    8 +
    shareButtonWidth +
    8 +
    docsLinkWidth +
    8 +
    tasksToggleWidth +
    16;
  const showDocCount = !compact && vw >= minWidth && headerWidth >= minWidth;
  docCount.style.display = showDocCount ? "flex" : "none";
  const copyMinWidth = compact
    ? 8 +
      4 +
      outlineToggleWidth +
      copyWidth +
      8 +
      shareButtonWidth +
      8 +
      docsLinkWidth +
      8 +
      tasksToggleWidth
    : outlineToggleWidth +
      28 +
      12 +
      12 +
      copyWidth +
      8 +
      shareButtonWidth +
      8 +
      docsLinkWidth +
      8 +
      tasksToggleWidth;
  copyButtonEl.style.display =
    showShare && headerWidth >= copyMinWidth ? "" : "none";
}

export function fitHeader() {
  const vw = getRoot().clientWidth;
  const outlineNav = byId("outline");
  const tasksNav = byId("tasks");
  const outlineOpen = outlineNav.classList.contains("open");
  const tasksOpen = tasksNav.classList.contains("open");
  const headerWidth = headerWidthFor(vw, outlineOpen, tasksOpen);
  const compact = updateToggleClasses(headerWidth, outlineOpen, tasksOpen);
  updateActionVisibility(vw, headerWidth, compact);
}

export function updateDocCount() {
  const docCount = byId("doc-count");
  const doc = state.view.state.doc;
  const text = doc.toString();
  const lineCount = text.length === 0 ? 0 : doc.lines;
  const charCount = [...text].length;
  docCount.textContent = `${lineCount} ${lineCount === 1 ? "linha" : "linhas"} · ${charCount} ${charCount === 1 ? "caractere" : "caracteres"}`;
  measureHeaderParts();
  measureDocCount();
  fitHeader();
}
