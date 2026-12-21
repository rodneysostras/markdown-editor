import { EditorState } from "@codemirror/state";
import { state } from "../../app/state.js";
import { editorExtensions } from "../editor/editor.js";
import { updateDocCount } from "../layout/layout.js";
import { renderOutline } from "../outline/outline.js";
import { renderTasks } from "../tasks/tasks.js";
import { bindHandleToRoute, readHandleText } from "./handles.js";
import { setCurrentRoute } from "./routes.js";
import {
  askUnsaved,
  cancelSaveTimer,
  downloadCurrent,
  flushSave,
  hasUnsavedChanges,
  showFileStatus,
  showWarning,
} from "./storage.js";

async function resolveDroppedFile(items, files, fsa) {
  let handles = [];
  try {
    const handlePromises = fsa
      ? items.map((item) => item.getAsFileSystemHandle())
      : [];
    handles = fsa ? await Promise.all(handlePromises) : [];
  } catch {
    showWarning("Não foi possível abrir o arquivo");
    return null;
  }
  const count = fsa ? handles.length : files.length;
  if (count > 1) {
    showWarning("Solte um arquivo por vez");
    return null;
  }
  if (count === 0) return null;
  if (fsa) {
    const handle = handles[0];
    if (handle?.kind !== "file" || !/\.(md|markdown)$/i.test(handle.name)) {
      showWarning("Só arquivos .md ou .markdown");
      return null;
    }
    return { handle, name: handle.name };
  }
  if (!/\.(md|markdown)$/i.test(files[0].name)) {
    showWarning("Só arquivos .md ou .markdown");
    return null;
  }
  return { handle: null, name: files[0].name };
}

async function confirmReplaceCurrent() {
  if (state.frozen) return true;
  if (state.fileHandle === null && hasUnsavedChanges()) {
    const choice = await askUnsaved();
    if (choice === "cancel") return false;
    if (choice === "save") {
      downloadCurrent(
        state.readOnly && state.fileName ? state.fileName : "markdown.md",
      );
    }
  }
  return true;
}

async function readDroppedText(fsa, handle, files) {
  if (fsa) {
    const read = await readHandleText(handle);
    if (read.reason === "permission") {
      showWarning("Permissão para salvar negada");
      return null;
    }
    if (read.reason === "read") {
      showWarning("Não foi possível abrir o arquivo");
      return null;
    }
    return read.text;
  }
  try {
    return await files[0].text();
  } catch {
    showWarning("Não foi possível abrir o arquivo");
    return null;
  }
}

function setDroppedDocument(doc) {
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
  state.view.focus();
  showFileStatus(state.readOnly ? "Somente leitura" : "Salvo");
}

export async function openDroppedFile(items, files, fsa) {
  const resolved = await resolveDroppedFile(items, files, fsa);
  if (!resolved) return;
  const { handle, name } = resolved;
  if (!(await confirmReplaceCurrent())) return;
  if (state.fileHandle !== null && !(await flushSave())) return;
  const text = await readDroppedText(fsa, handle, files);
  if (text === null) return;
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.fileHandle = fsa ? handle : null;
  if (!fsa) setCurrentRoute(null);
  state.fileName = name;
  state.readOnly = !fsa;
  state.frozen = false;
  const doc = text.replace(/\r\n?/g, "\n");
  setDroppedDocument(doc);
  if (
    fsa &&
    (location.protocol === "http:" || location.protocol === "https:")
  ) {
    try {
      await bindHandleToRoute(handle);
    } catch {}
  }
}
