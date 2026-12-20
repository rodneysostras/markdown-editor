import { state } from "../../app/state.js";

let nav = null;
let dragging = null;

function taskLi(target) {
  if (!(target instanceof Element) || !nav) return null;
  const li = target.closest("li.tasks-task");
  return li && nav.contains(li) ? li : null;
}

function clearDrag() {
  if (!nav) return;
  if (dragging?.li) dragging.li.classList.remove("tasks-dragging");
  for (const el of nav.querySelectorAll(
    ".tasks-drop-before, .tasks-drop-after",
  ))
    el.classList.remove("tasks-drop-before", "tasks-drop-after");
  dragging = null;
}

function reorderTask(sourcePos, targetPos, placeAfter) {
  const doc = state.view.state.doc;
  const source = doc.lineAt(sourcePos);
  const target = doc.lineAt(targetPos);
  if (source.number === target.number) return;
  const lines = [];
  for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const [moved] = lines.splice(source.number - 1, 1);
  const targetIndex =
    source.number < target.number ? target.number - 2 : target.number - 1;
  lines.splice(targetIndex + (placeAfter ? 1 : 0), 0, moved);
  state.view.dispatch({
    changes: { from: 0, to: doc.length, insert: lines.join("\n") },
  });
}

function handleDragStart(event) {
  if (state.frozen) {
    event.preventDefault();
    return;
  }
  const li = taskLi(event.target);
  if (!li) return;
  clearDrag();
  const pos = Number(li.dataset.pos);
  if (!Number.isFinite(pos)) return;
  dragging = { li, pos };
  li.classList.add("tasks-dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(pos));
  }
}

function handleDragOver(event) {
  if (!dragging) return;
  const li = taskLi(event.target);
  if (!li || li === dragging.li) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  const rect = li.getBoundingClientRect();
  const after = event.clientY > rect.top + rect.height / 2;
  for (const el of nav.querySelectorAll(
    ".tasks-drop-before, .tasks-drop-after",
  ))
    if (el !== li) el.classList.remove("tasks-drop-before", "tasks-drop-after");
  li.classList.toggle("tasks-drop-before", !after);
  li.classList.toggle("tasks-drop-after", after);
}

function handleDrop(event) {
  if (!dragging) return;
  const li = taskLi(event.target);
  if (!li || li === dragging.li) {
    clearDrag();
    return;
  }
  event.preventDefault();
  const rect = li.getBoundingClientRect();
  const after = event.clientY > rect.top + rect.height / 2;
  const pos = dragging.pos;
  const targetPos = Number(li.dataset.pos);
  clearDrag();
  if (Number.isFinite(pos) && Number.isFinite(targetPos))
    reorderTask(pos, targetPos, after);
}

export function initTaskDrag(tasksNav) {
  nav = tasksNav;
  tasksNav.addEventListener("dragstart", handleDragStart);
  tasksNav.addEventListener("dragover", handleDragOver);
  tasksNav.addEventListener("drop", handleDrop);
  tasksNav.addEventListener("dragend", clearDrag);
}
