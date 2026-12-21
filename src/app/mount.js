import { localPersistence } from "markdown-editor/storage/local";
import { initEditor } from "../domains/editor/editor.js";
import { flushSave, saveNow } from "../domains/files/autosave.js";
import { initDialogs } from "../domains/files/dialogs.js";
import { applyDocument, onDocumentChange } from "../domains/files/documents.js";
import {
  assertPersistence,
  getPersistence,
  setPersistence,
} from "../domains/files/persistence.js";
import { cancelSaveTimer } from "../domains/files/status.js";
import { initStorage } from "../domains/files/storage.js";
import {
  applyLayout,
  initLayout,
  updateDocCount,
} from "../domains/layout/layout.js";
import { initTopbar } from "../domains/layout/topbar.js";
import { initOutline, renderOutline } from "../domains/outline/outline.js";
import { initTasks, renderTasks } from "../domains/tasks/tasks.js";
import { setRoot } from "./dom.js";
import { clearEvents, on as onEvent } from "./events.js";
import { runCleanups } from "./lifecycle.js";
import { resetState, state } from "./state.js";
import { editorTemplate } from "./template.js";

function injectTemplate(container) {
  const count = container.childNodes.length;
  container.insertAdjacentHTML("beforeend", editorTemplate);
  return [...container.childNodes].slice(count);
}

function clearWarningTimer() {
  if (state.warningTimer !== null) {
    clearTimeout(state.warningTimer);
    state.warningTimer = null;
  }
}

function resetContainer(container) {
  container.classList.remove(
    "md-editor",
    "outline-open",
    "tasks-open",
    "resizing",
  );
  delete container.dataset.layout;
  container.style.removeProperty("--outline-w");
  container.style.removeProperty("--tasks-w");
}

function teardown(container, added) {
  cancelSaveTimer();
  clearWarningTimer();
  runCleanups();
  clearEvents();
  resetState();
  for (const node of added) node.remove();
  resetContainer(container);
  setRoot(document);
}

function createController(container, added) {
  let destroyed = false;
  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      teardown(container, added);
    },
    on: onEvent,
    getText: () => (destroyed ? "" : (state.view?.state.doc.toString() ?? "")),
    getDocument: () => ({
      id: destroyed ? null : state.docId,
      name: destroyed ? "" : state.fileName,
      readOnly: destroyed ? false : state.readOnly,
    }),
    async open(id) {
      if (destroyed) return false;
      const doc = await getPersistence().open(id);
      if (!doc || destroyed) return false;
      applyDocument(doc);
      return true;
    },
    async create(input) {
      if (destroyed) return null;
      const doc = await getPersistence().create(input);
      if (!doc || destroyed) return null;
      applyDocument(doc);
      return doc;
    },
    async importFile(source) {
      if (destroyed) return { document: null, reason: "read" };
      const result = await getPersistence().importLocalFile(source);
      if (result.document && !destroyed) applyDocument(result.document);
      return result;
    },
    async save() {
      if (destroyed) return;
      await saveNow();
    },
    async flush() {
      if (destroyed) return false;
      return flushSave();
    },
  };
}

export function mountMarkdownEditor(container, options = {}) {
  if (!(container instanceof Element)) {
    throw new TypeError("Container must be an Element");
  }
  const persistence = assertPersistence(
    options?.persistence ?? localPersistence,
  );
  if (state.view) throw new Error("Markdown editor already mounted");
  setRoot(container);
  setPersistence(persistence);
  container.classList.add("md-editor");
  const added = injectTemplate(container);
  resetState();
  initEditor({ onDocChange: onDocumentChange });
  initLayout();
  initOutline();
  initTasks();
  initTopbar({ shareLinks: options?.shareLinks === true });
  renderOutline();
  renderTasks();
  updateDocCount();
  applyLayout();
  initStorage();
  initDialogs();
  return createController(container, added);
}
