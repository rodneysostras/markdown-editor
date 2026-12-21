import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import { isDialogOpen } from "../files/dialog-controls.js";
import {
  applyLayout,
  attachResize,
  focusHeaderToggle,
} from "../layout/layout.js";
import { setTasksOpen } from "../tasks/tasks.js";

const OUTLINE_SKIP = new Set([
  "EmphasisMark",
  "StrikethroughMark",
  "CodeMark",
  "LinkMark",
  "LinkTitle",
  "LinkLabel",
  "URL",
  "TaskMarker",
]);

export function headingLabel(node, doc) {
  let text = "";
  const collect = (parent) => {
    let pos = parent.from;
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.from > pos) text += doc.sliceString(pos, child.from);
      const keepUrl = child.name === "URL" && child.parent?.name === "Autolink";
      if (
        child.name === "HeaderMark" ||
        (OUTLINE_SKIP.has(child.name) && !keepUrl)
      ) {
        // Skip delimiter/target nodes and their ranges.
      } else if (!child.firstChild || keepUrl) {
        text += doc.sliceString(child.from, child.to);
      } else {
        collect(child);
      }
      pos = child.to;
    }
    if (parent.to > pos) text += doc.sliceString(pos, parent.to);
  };
  collect(node);
  return text.replace(/\s+/g, " ").trim();
}

export function outlineHeadings(docState) {
  const tree =
    ensureSyntaxTree(docState, docState.doc.length, 200) ??
    syntaxTree(docState);
  const headings = [];
  tree.iterate({
    enter: (node) => {
      const match = /^ATXHeading([1-6])$/.exec(node.name);
      if (!match) return;
      const text = headingLabel(node.node, docState.doc);
      if (text)
        headings.push({ level: Number(match[1]), text, pos: node.from });
    },
  });
  return headings;
}

export function renderOutline() {
  const outlineNav = byId("outline");
  const headings = outlineHeadings(state.view.state);
  outlineNav.replaceChildren();
  if (headings.length === 0) {
    const empty = document.createElement("p");
    empty.className = "outline-empty";
    empty.textContent = "Sem títulos";
    outlineNav.appendChild(empty);
    return;
  }
  const root = document.createElement("ul");
  root.className = "outline-tree";
  const stack = [{ level: 0, list: root }];
  for (const heading of headings) {
    while (stack.length > 1 && stack[stack.length - 1].level >= heading.level)
      stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent.list) {
      parent.list = document.createElement("ul");
      parent.list.className = "outline-tree";
      parent.li.appendChild(parent.list);
    }
    const li = document.createElement("li");
    const item = document.createElement("button");
    item.type = "button";
    item.className = "outline-item";
    item.dataset.pos = String(heading.pos);
    item.textContent = heading.text;
    li.appendChild(item);
    parent.list.appendChild(li);
    stack.push({ level: heading.level, li, list: null });
  }
  outlineNav.appendChild(root);
}

export function setOutlineOpen(open) {
  const outlineNav = byId("outline");
  const outlineToggle = byId("outline-toggle");
  const outlineResize = byId("outline-resize");
  const restoreFocus = !open && outlineNav.contains(document.activeElement);
  outlineNav.classList.toggle("open", open);
  getRoot().classList.toggle("outline-open", open);
  outlineNav.setAttribute("aria-hidden", String(!open));
  outlineNav.toggleAttribute("inert", !open);
  outlineToggle.setAttribute("aria-expanded", String(open));
  outlineResize.hidden = !open;
  outlineResize.tabIndex = open ? 0 : -1;
  applyLayout();
  if (restoreFocus) focusHeaderToggle(outlineToggle);
}

function handleEscape(event) {
  if (event.key !== "Escape" || isDialogOpen()) return;
  const outlineNav = byId("outline");
  const tasksNav = byId("tasks");
  const tasksOpen = tasksNav.classList.contains("open");
  const outlineOpen = outlineNav.classList.contains("open");
  if (!tasksOpen && !outlineOpen) return;
  const active = document.activeElement;
  if (tasksOpen && active && tasksNav.contains(active)) {
    setTasksOpen(false);
  } else if (outlineOpen && active && outlineNav.contains(active)) {
    setOutlineOpen(false);
  } else {
    if (outlineOpen) setOutlineOpen(false);
    if (tasksOpen) setTasksOpen(false);
  }
}

export function initOutline() {
  const outlineNav = byId("outline");
  const outlineToggle = byId("outline-toggle");
  attachResize(byId("outline-resize"), "outline");
  listen(outlineToggle, "click", () => {
    setOutlineOpen(!outlineNav.classList.contains("open"));
  });
  listen(outlineNav, "click", (event) => {
    if (!(event.target instanceof Element)) return;
    const item = event.target.closest(".outline-item");
    if (!item || !outlineNav.contains(item)) return;
    const pos = Number(item.dataset.pos);
    if (!Number.isFinite(pos) || pos < 0 || pos > state.view.state.doc.length)
      return;
    const line = state.view.state.doc.lineAt(Math.trunc(pos));
    state.view.dispatch({
      effects: EditorView.scrollIntoView(line.from, { y: "start" }),
    });
  });
  listen(getRoot(), "keydown", handleEscape);
}
