import { emit } from "../../app/events.js";
import { state } from "../../app/state.js";
import { updateDocCount } from "../layout/layout.js";
import { renderOutline } from "../outline/outline.js";
import { renderTasks } from "../tasks/tasks.js";
import { scheduleSave } from "./autosave.js";
import { getCurrentRoute, isSharedRoute, setCurrentRoute } from "./routes.js";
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

export function applyDocument(doc) {
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.docId = doc.id;
  state.fileName = doc.name;
  state.readOnly = doc.readOnly;
  setCurrentRoute(doc.id ?? null);
  loadEditorDocument(doc.text);
  showFileStatus(doc.readOnly ? "Somente leitura" : "Salvo");
  emit("document-open", {
    document: {
      id: state.docId,
      name: state.fileName,
      readOnly: state.readOnly,
    },
  });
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
  setCurrentRoute(route);
  loadEditorDocument(text);
  showSharedStatus();
  emit("document-open", {
    document: {
      id: state.docId,
      name: state.fileName,
      readOnly: state.readOnly,
    },
  });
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
