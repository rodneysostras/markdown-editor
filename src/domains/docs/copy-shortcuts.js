import { state } from "../../app/state.js";

function isModShortcut(event, key) {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === key
  );
}

function isEditableTarget(target) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches("input, textarea, select, [contenteditable='true']"))
  );
}

function coversWholeDocument(view) {
  const { from, to } = view.state.selection.main;
  return from === 0 && to === view.state.doc.length;
}

function handleKeydown(event) {
  if (!state.frozen) return;
  const view = state.view;
  if (!view || isEditableTarget(event.target)) return;
  if (isModShortcut(event, "a")) {
    event.preventDefault();
    view.dispatch({
      selection: { anchor: 0, head: view.state.doc.length },
    });
    return;
  }
  if (!isModShortcut(event, "c") || !coversWholeDocument(view)) return;
  if (!navigator.clipboard) return;
  event.preventDefault();
  void navigator.clipboard
    .writeText(view.state.doc.toString())
    .catch(() => undefined);
}

export function initDocsCopyShortcuts() {
  window.addEventListener("keydown", handleKeydown, true);
}
