import { EditorView } from "@codemirror/view";
import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import {
  applyLayout,
  attachResize,
  focusHeaderToggle,
} from "../layout/layout.js";
import { outlineHeadings } from "../outline/outline.js";
import { initTaskDrag } from "./task-drag.js";
import { buildTaskList, pruneTaskEntries, tasksFor } from "./task-list.js";

export { buildTaskList, pruneTaskEntries, tasksFor } from "./task-list.js";

export function renderTasks() {
  const tasksNav = byId("tasks");
  const focused = document.activeElement;
  const focusedPos =
    focused instanceof Element &&
    focused.classList.contains("tasks-checkbox") &&
    tasksNav.contains(focused)
      ? focused.dataset.pos
      : null;
  tasksNav.replaceChildren();
  const tasks = tasksFor(state.view.state);
  if (tasks.length === 0) {
    const empty = document.createElement("p");
    empty.className = "outline-empty";
    empty.textContent = "Sem tarefas";
    tasksNav.appendChild(empty);
    return;
  }
  const headings = outlineHeadings(state.view.state);
  const rootItems = [];
  const stack = [];
  let hi = 0;
  let ti = 0;
  while (hi < headings.length || ti < tasks.length) {
    const heading = hi < headings.length ? headings[hi] : null;
    const task = ti < tasks.length ? tasks[ti] : null;
    if (heading && (!task || heading.pos < task.pos)) {
      hi++;
      while (stack.length > 0 && stack[stack.length - 1].level >= heading.level)
        stack.pop();
      const parentItems =
        stack.length > 0 ? stack[stack.length - 1].items : rootItems;
      const section = { type: "section", heading, items: [] };
      parentItems.push(section);
      stack.push({ level: heading.level, items: section.items });
    } else {
      ti++;
      const parentItems =
        stack.length > 0 ? stack[stack.length - 1].items : rootItems;
      parentItems.push({ type: "task", task });
    }
  }
  tasksNav.appendChild(
    buildTaskList(pruneTaskEntries(rootItems), { disabled: state.frozen }),
  );
  if (focusedPos !== null) {
    const next = [...tasksNav.querySelectorAll(".tasks-checkbox")].find(
      (input) => input.dataset.pos === focusedPos,
    );
    if (next) next.focus({ preventScroll: true });
  }
}

export function setTasksOpen(open) {
  const tasksNav = byId("tasks");
  const tasksToggle = byId("tasks-toggle");
  const tasksResize = byId("tasks-resize");
  const restoreFocus = !open && tasksNav.contains(document.activeElement);
  tasksNav.classList.toggle("open", open);
  getRoot().classList.toggle("tasks-open", open);
  tasksNav.toggleAttribute("inert", !open);
  tasksNav.setAttribute("aria-hidden", String(!open));
  tasksToggle.setAttribute("aria-expanded", String(open));
  tasksResize.hidden = !open;
  tasksResize.tabIndex = open ? 0 : -1;
  applyLayout();
  if (restoreFocus) focusHeaderToggle(tasksToggle);
}

function handleTasksChange(event) {
  if (state.frozen) {
    renderTasks();
    return;
  }
  if (
    !(event.target instanceof HTMLInputElement) ||
    !event.target.classList.contains("tasks-checkbox")
  )
    return;
  const pos = Number(event.target.dataset.pos);
  if (
    !Number.isInteger(pos) ||
    pos < 0 ||
    pos > state.view.state.doc.length - 3
  ) {
    renderTasks();
    return;
  }
  const current = state.view.state.doc.sliceString(pos, pos + 3);
  if (current !== "[ ]" && current !== "[x]" && current !== "[X]") {
    renderTasks();
    return;
  }
  state.view.dispatch({
    changes: {
      from: pos,
      to: pos + 3,
      insert: current === "[ ]" ? "[x]" : "[ ]",
    },
  });
}

function handleTasksClick(event) {
  if (!(event.target instanceof Element)) return;
  const tasksNav = byId("tasks");
  const button = event.target.closest(
    "button.tasks-item, button.tasks-heading",
  );
  if (!button || !tasksNav.contains(button)) return;
  const pos = Number(button.dataset.pos);
  if (!Number.isFinite(pos) || pos < 0 || pos > state.view.state.doc.length)
    return;
  const line = state.view.state.doc.lineAt(Math.trunc(pos));
  state.view.dispatch({
    effects: EditorView.scrollIntoView(line.from, { y: "start" }),
  });
}

export function initTasks() {
  const tasksNav = byId("tasks");
  const tasksToggle = byId("tasks-toggle");
  initTaskDrag(tasksNav);
  attachResize(byId("tasks-resize"), "tasks");
  listen(tasksToggle, "click", () => {
    setTasksOpen(!tasksNav.classList.contains("open"));
  });
  listen(tasksNav, "change", handleTasksChange);
  listen(tasksNav, "click", handleTasksClick);
}
