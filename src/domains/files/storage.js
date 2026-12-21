import { EditorState } from "@codemirror/state";
import { state } from "../../app/state.js";
import { editorExtensions } from "../editor/editor.js";
import { updateDocCount } from "../layout/layout.js";
import { renderOutline } from "../outline/outline.js";
import { renderTasks } from "../tasks/tasks.js";
import { closeShareLimit, unsavedDialog } from "./dialog-controls.js";
import { setCurrentRoute } from "./routes.js";
import { cancelSaveTimer, showStatus } from "./status.js";

export {
  flushSave,
  initStorage,
  runWrites,
  saveNow,
  scheduleSave,
} from "./autosave.js";
export { downloadCurrent } from "./download.js";
export {
  cancelSaveTimer,
  showFileStatus,
  showStatus,
  showWarning,
} from "./status.js";

export function finishUnsaved(choice) {
  if (!state.unsavedResolve) return;
  const resolve = state.unsavedResolve;
  state.unsavedResolve = null;
  if (unsavedDialog.open) unsavedDialog.close();
  resolve(choice);
}

export function askUnsaved() {
  return new Promise((resolve) => {
    state.unsavedResolve = resolve;
    unsavedDialog.showModal();
  });
}

export function hasUnsavedChanges() {
  return state.view.state.doc.toString() !== state.lastSavedText;
}

export function resetToEmptyDocument() {
  closeShareLimit();
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.fileHandle = null;
  state.fileName = "";
  state.readOnly = false;
  state.frozen = false;
  setCurrentRoute(null);
  state.lastSavedText = "";
  state.view.setState(
    EditorState.create({ doc: "", extensions: editorExtensions }),
  );
  renderOutline();
  renderTasks();
  updateDocCount();
  state.currentFileStatus = "";
  state.currentStatusAlert = "";
  showStatus("");
}

export function loadEditorDocument(text, { focus = true } = {}) {
  closeShareLimit();
  const doc = text.replace(/\r\n?/g, "\n");
  state.openingFile = true;
  try {
    state.view.setState(
      EditorState.create({ doc, extensions: editorExtensions }),
    );
  } finally {
    state.openingFile = false;
  }
  renderOutline();
  renderTasks();
  updateDocCount();
  state.lastSavedText = doc;
  if (focus) state.view.focus();
  return doc;
}
