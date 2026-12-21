import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { headingLabel } from "../outline/outline.js";

export function tasksFor(docState) {
  const tree =
    ensureSyntaxTree(docState, docState.doc.length, 200) ??
    syntaxTree(docState);
  const found = [];
  tree.iterate({
    enter: (node) => {
      if (node.name !== "TaskMarker") return;
      let task = node.node.parent;
      while (task && task.name !== "Task") task = task.parent;
      if (!task) return;
      const pos = node.from;
      const marker = docState.doc.sliceString(pos, pos + 3);
      if (
        marker[0] !== "[" ||
        marker[2] !== "]" ||
        (marker[1] !== " " && marker[1] !== "x" && marker[1] !== "X")
      )
        return;
      const text = headingLabel(task, docState.doc);
      if (!text) return;
      found.push({
        pos,
        checked: marker[1] === "x" || marker[1] === "X",
        text,
      });
    },
  });
  return found;
}

export function pruneTaskEntries(entries) {
  const kept = [];
  for (const entry of entries) {
    if (entry.type === "task") {
      kept.push(entry);
      continue;
    }
    const children = pruneTaskEntries(entry.items);
    if (children.length > 0)
      kept.push({ type: "section", heading: entry.heading, items: children });
  }
  return kept;
}

export function buildTaskList(entries, { disabled = false } = {}) {
  const list = document.createElement("ul");
  list.className = "outline-tree";
  for (const entry of entries) {
    const li = document.createElement("li");
    if (entry.type === "task") {
      li.className = "tasks-task";
      li.dataset.pos = String(entry.task.pos);
      if (!disabled) li.draggable = true;
      const row = document.createElement("div");
      row.className = "tasks-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "tasks-checkbox";
      checkbox.dataset.pos = String(entry.task.pos);
      checkbox.checked = entry.task.checked;
      checkbox.disabled = disabled;
      checkbox.setAttribute("aria-label", "Marcar tarefa");
      const item = document.createElement("button");
      item.type = "button";
      item.className = "outline-item tasks-item";
      item.dataset.pos = String(entry.task.pos);
      item.textContent = entry.task.text;
      if (disabled) {
        row.append(checkbox, item);
      } else {
        const handle = document.createElement("span");
        handle.className = "tasks-drag-handle";
        handle.draggable = true;
        handle.setAttribute("aria-hidden", "true");
        row.append(handle, checkbox, item);
      }
      li.appendChild(row);
    } else {
      li.className = "tasks-section";
      const heading = document.createElement("button");
      heading.type = "button";
      heading.className = "outline-item tasks-heading";
      heading.dataset.pos = String(entry.heading.pos);
      heading.textContent = entry.heading.text;
      li.appendChild(heading);
      li.appendChild(buildTaskList(entry.items, { disabled }));
    }
    list.appendChild(li);
  }
  return list;
}
