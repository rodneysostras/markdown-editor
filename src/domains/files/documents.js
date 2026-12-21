import { emit } from "../../app/events.js";
import { state } from "../../app/state.js";
import { DOCS_MARKDOWN } from "../docs/guide.js";
import { setEditorFrozen } from "../editor/editor.js";
import { updateDocCount } from "../layout/layout.js";
import { renderOutline } from "../outline/outline.js";
import { renderTasks } from "../tasks/tasks.js";
import { scheduleSave } from "./autosave.js";
import {
  DOCS_ROUTE,
  getCurrentRoute,
  isSharedRoute,
  setCurrentRoute,
} from "./routes.js";
import {
  cancelSaveTimer,
  loadEditorDocument,
  showFileStatus,
  showStatus,
} from "./storage.js";

export {
  closeInvalidShare,
  closeNotFound,
  closeShareLimit,
  openInvalidShare,
  openNotFound,
} from "./dialog-controls.js";
export { openDroppedFile } from "./drop.js";

function emitDocumentOpen() {
  emit("document-open", {
    document: {
      id: state.docId,
      name: state.fileName,
      readOnly: state.readOnly,
    },
  });
}

export function applyDocument(doc) {
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.docId = doc.id;
  state.fileName = doc.name;
  state.readOnly = doc.readOnly;
  state.frozen = false;
  setCurrentRoute(doc.id ?? null);
  loadEditorDocument(doc.text);
  showFileStatus(doc.readOnly ? "Somente leitura" : "Salvo");
  emitDocumentOpen();
}

export function showSharedStatus() {
  state.currentFileStatus = "Link compartilhado";
  state.currentStatusAlert =
    state.view.state.doc.toString() !== state.lastSavedText
      ? "Edição não foi salva"
      : "";
  showStatus(state.currentFileStatus, state.currentStatusAlert);
}

export function applySharedDocument(route, text) {
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.docId = null;
  state.fileName = "";
  state.readOnly = true;
  state.frozen = false;
  setCurrentRoute(route);
  loadEditorDocument(text);
  showSharedStatus();
  emitDocumentOpen();
}

export function applyDocsDocument() {
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.docId = null;
  state.fileName = DOCS_ROUTE;
  state.readOnly = true;
  state.frozen = true;
  setCurrentRoute(DOCS_ROUTE);
  loadEditorDocument(DOCS_MARKDOWN, { focus: false });
  setEditorFrozen(state.view, true);
  state.view.scrollDOM.scrollTop = 0;
  state.view.scrollDOM.scrollLeft = 0;
  showFileStatus("Somente leitura");
  emitDocumentOpen();
}

export function onDocumentChange() {
  renderOutline();
  renderTasks();
  updateDocCount();
  emit("document-change", { text: state.view.state.doc.toString() });
  if (state.openingFile) return;
  if (state.docId) scheduleSave();
  else if (isSharedRoute(getCurrentRoute())) showSharedStatus();
}
