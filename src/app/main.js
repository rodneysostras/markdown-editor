import { EditorState } from "@codemirror/state";
import {
  appRouteUrl,
  decodeSharedRoute,
  getCurrentRoute,
  getHandledHref,
  isSharedRoute,
  localRouteForName,
  readStartupRoute,
  routeFromHash,
  setCurrentRoute,
  setHandledHref,
  setHistoryUrl,
} from "../domains/files/routes.js";
import { bindHandleToRoute, getHandle, readHandleText } from "../domains/files/handles.js";
import { editorExtensions, initEditor } from "../domains/editor/editor.js";
import { applyLayout, initLayout, updateDocCount } from "../domains/layout/layout.js";
import { initTopbar } from "../domains/layout/topbar.js";
import { initOutline, renderOutline } from "../domains/outline/outline.js";
import { initTasks, renderTasks, setTasksOpen } from "../domains/tasks/tasks.js";
import "./app.css";
import "./pwa.js";

const view = initEditor({
  onDocChange: () => {
    renderOutline();
    renderTasks();
    updateDocCount();
    if (!openingFile) {
      if (fileHandle) scheduleSave();
      else if (isSharedRoute(getCurrentRoute())) showSharedStatus();
    }
  },
});
initLayout();
initOutline({
  setTasksOpen,
  isDialogOpen: () =>
    unsavedDialog.open || notFoundDialog.open || invalidShareDialog.open || shareLimitDialog.open,
});
initTasks();
initTopbar({ showWarning });
renderOutline();
renderTasks();
updateDocCount();
applyLayout();

const statusEl = document.getElementById("status");
const unsavedDialog = document.getElementById("unsaved-dialog");
const notFoundDialog = document.getElementById("not-found-dialog");
const invalidShareDialog = document.getElementById("invalid-share-dialog");
const shareLimitDialog = document.getElementById("share-limit-dialog");
let missingRoute = null;
let navigationToken = 0;
let fileHandle = null;
let fileName = "";
let readOnly = false;
let openingFile = false;
let dropBusy = false;
let currentFileStatus = "";
let currentStatusAlert = "";
let warningTimer = null;
let unsavedResolve = null;
let lastSavedText = "";
let lastWriteFailed = false;
let saveTimer = null;
let saveToken = 0;
let saveDirty = false;
let writeLoop = null;

function showStatus(text, alert = "") {
  if (warningTimer !== null) {
    clearTimeout(warningTimer);
    warningTimer = null;
  }
  if (!alert) {
    statusEl.textContent = text;
    return;
  }
  const span = document.createElement("span");
  span.className = "status-alert";
  span.textContent = alert;
  statusEl.replaceChildren(`${text} - `, span);
}

function showFileStatus(state) {
  currentFileStatus = `${fileName} · ${state}`;
  currentStatusAlert = "";
  showStatus(currentFileStatus);
}

function showWarning(text) {
  showStatus(text);
  warningTimer = setTimeout(() => {
    warningTimer = null;
    showStatus(currentFileStatus, currentStatusAlert);
  }, 3000);
}

function cancelSaveTimer() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveToken++;
}

function scheduleSave() {
  if (!fileHandle || readOnly) return;
  showFileStatus("Salvando…");
  cancelSaveTimer();
  const token = saveToken;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (token !== saveToken) return;
    saveDirty = true;
    void runWrites();
  }, 500);
}

function runWrites() {
  if (writeLoop) return writeLoop;
  const loop = (async () => {
    while (saveDirty && fileHandle) {
      saveDirty = false;
      const handle = fileHandle;
      const text = view.state.doc.toString();
      let w = null;
      try {
        w = await handle.createWritable();
        await w.write(text);
        await w.close();
      } catch {
        if (w) {
          try {
            await w.abort?.();
          } catch {}
        }
        if (handle !== fileHandle) continue;
        lastWriteFailed = true;
        saveDirty = false;
        showFileStatus("Falha ao salvar");
        break;
      }
      if (handle !== fileHandle) continue;
      lastSavedText = text;
      lastWriteFailed = false;
      if (saveDirty || saveTimer !== null || view.state.doc.toString() !== text) {
        showFileStatus("Salvando…");
      } else {
        showFileStatus("Salvo");
      }
    }
  })();
  writeLoop = loop.finally(() => {
    writeLoop = null;
  });
  return writeLoop;
}

async function flushSave() {
  if (!fileHandle || readOnly) return false;
  if (saveTimer !== null) {
    cancelSaveTimer();
    saveDirty = true;
  }
  const isSaved = () => view.state.doc.toString() === lastSavedText && !lastWriteFailed;
  let retriedAfterFailure = false;
  while (fileHandle && (saveDirty || writeLoop !== null || !isSaved() || saveTimer !== null)) {
    if (writeLoop) {
      await writeLoop;
    } else {
      if (lastWriteFailed && !saveDirty && saveTimer === null) {
        if (retriedAfterFailure || view.state.doc.toString() === lastSavedText) break;
        retriedAfterFailure = true;
        saveDirty = true;
      }
      await runWrites();
    }
    if (saveTimer !== null) {
      cancelSaveTimer();
      saveDirty = true;
    }
  }
  return isSaved();
}

let savingPromise = null;

async function saveNow() {
  if (fileHandle !== null && !readOnly) {
    const nothingPending =
      saveTimer === null &&
      writeLoop === null &&
      !saveDirty &&
      view.state.doc.toString() === lastSavedText &&
      !lastWriteFailed;
    if (nothingPending) {
      showFileStatus("Salvo");
      return;
    }
    if (saveTimer !== null) {
      cancelSaveTimer();
      saveDirty = true;
    }
    showFileStatus("Salvando…");
    if (!savingPromise) {
      savingPromise = flushSave().finally(() => {
        savingPromise = null;
      });
    }
    await savingPromise;
    if (
      view.state.doc.toString() === lastSavedText &&
      writeLoop === null &&
      !saveDirty &&
      saveTimer === null
    ) {
      lastWriteFailed = false;
      showFileStatus("Salvo");
    }
    return;
  }
  downloadCurrent(readOnly && fileName ? fileName : "markdown.md");
  showWarning("Download iniciado");
}

document.addEventListener("keydown", (event) => {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.shiftKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  if (event.repeat || unsavedDialog.open) return;
  void saveNow();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void flushSave();
});
window.addEventListener("pagehide", () => {
  void flushSave();
});

function finishUnsaved(choice) {
  if (!unsavedResolve) return;
  const resolve = unsavedResolve;
  unsavedResolve = null;
  if (unsavedDialog.open) unsavedDialog.close();
  resolve(choice);
}

document.getElementById("unsaved-save").addEventListener("click", () => finishUnsaved("save"));
document.getElementById("unsaved-discard").addEventListener("click", () => finishUnsaved("discard"));
unsavedDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  finishUnsaved("cancel");
});

function askUnsaved() {
  return new Promise((resolve) => {
    unsavedResolve = resolve;
    unsavedDialog.showModal();
  });
}

function downloadCurrent(name) {
  const blob = new Blob([view.state.doc.toString()], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resetToEmptyDocument() {
  closeShareLimit();
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = null;
  fileName = "";
  readOnly = false;
  setCurrentRoute(null);
  lastSavedText = "";
  view.setState(EditorState.create({ doc: "", extensions: editorExtensions }));
  renderOutline();
  renderTasks();
  updateDocCount();
  currentFileStatus = "";
  currentStatusAlert = "";
  if (warningTimer !== null) {
    clearTimeout(warningTimer);
    warningTimer = null;
  }
  statusEl.textContent = "";
}

function loadEditorDocument(text) {
  closeShareLimit();
  const doc = text.replace(/\r\n?/g, "\n");
  openingFile = true;
  try {
    view.setState(EditorState.create({ doc, extensions: editorExtensions }));
  } finally {
    openingFile = false;
  }
  renderOutline();
  renderTasks();
  updateDocCount();
  lastSavedText = doc;
  view.focus();
  return doc;
}

function applyRouteDocument(handle, route, text) {
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = handle;
  fileName = handle.name;
  readOnly = false;
  setCurrentRoute(route);
  loadEditorDocument(text);
  showFileStatus("Salvo");
}

function showSharedStatus() {
  currentFileStatus = "Link compartilhado";
  currentStatusAlert = view.state.doc.toString() !== lastSavedText ? "Edição não foi salva" : "";
  showStatus(currentFileStatus, currentStatusAlert);
}

function applySharedDocument(route, text) {
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = null;
  fileName = "";
  readOnly = true;
  setCurrentRoute(route);
  loadEditorDocument(text);
  showSharedStatus();
}

function openInvalidShare() {
  if (!invalidShareDialog.open) invalidShareDialog.showModal();
}

function closeInvalidShare() {
  if (invalidShareDialog.open) invalidShareDialog.close();
}

function closeShareLimit() {
  if (shareLimitDialog.open) shareLimitDialog.close();
}

function openSharedRoute(route) {
  const text = decodeSharedRoute(route);
  if (text === null) {
    resetToEmptyDocument();
    openInvalidShare();
    return false;
  }
  closeNotFound();
  closeInvalidShare();
  applySharedDocument(route, text);
  return true;
}

function closeNotFound() {
  missingRoute = null;
  if (notFoundDialog.open) notFoundDialog.close();
}

function openNotFound(route) {
  missingRoute = route;
  if (!notFoundDialog.open) notFoundDialog.showModal();
}

async function openRoute(route, token = navigationToken) {
  const handle = await getHandle(route);
  if (token !== navigationToken) return false;
  if (!handle) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  const read = await readHandleText(handle);
  if (token !== navigationToken) return false;
  if (read.text === null) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  applyRouteDocument(handle, route, read.text);
  return true;
}

notFoundDialog.addEventListener("close", () => {
  missingRoute = null;
});
document.getElementById("not-found-cancel").addEventListener("click", closeNotFound);
document.getElementById("invalid-share-close").addEventListener("click", closeInvalidShare);
document.getElementById("share-limit-cancel").addEventListener("click", () => {
  if (shareLimitDialog.open) shareLimitDialog.close();
});
document.getElementById("share-limit-download").addEventListener("click", () => {
  if (shareLimitDialog.open) shareLimitDialog.close();
  downloadCurrent(fileName || "markdown.md");
  showWarning("Download iniciado");
});
document.getElementById("not-found-locate").addEventListener("click", async () => {
  const route = missingRoute ?? routeFromHash();
  if (!route) {
    closeNotFound();
    return;
  }
  if (typeof window.showOpenFilePicker !== "function") {
    showWarning("Localizar arquivo não é suportado neste navegador");
    return;
  }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }],
    });
  } catch (error) {
    if (error?.name === "AbortError") return;
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  if (!handle || handle.kind !== "file" || !localRouteForName(handle.name)) {
    showWarning("Só arquivos .md ou .markdown");
    return;
  }
  const sameName = localRouteForName(handle.name) === route;
  const bound = await bindHandleToRoute(handle, { preferredRoute: sameName ? route : null });
  if (!bound) {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  closeNotFound();
  const read = await readHandleText(handle);
  if (read.text === null) {
    resetToEmptyDocument();
    openNotFound(bound);
    return;
  }
  applyRouteDocument(handle, bound, read.text);
});

function restoreRouteUrl() {
  const route = getCurrentRoute();
  if (!route) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  setHistoryUrl(appRouteUrl(route));
}

async function handlePopState(token) {
  const route = routeFromHash();
  if (route && route === getCurrentRoute()) return;
  if (fileHandle && !readOnly) {
    const ok = await flushSave();
    if (token !== navigationToken) return;
    if (!ok) {
      restoreRouteUrl();
      return;
    }
  }
  closeShareLimit();
  if (!route) {
    resetToEmptyDocument();
    closeNotFound();
    closeInvalidShare();
    return;
  }
  if (isSharedRoute(route)) {
    closeNotFound();
    closeInvalidShare();
    openSharedRoute(route);
    return;
  }
  closeInvalidShare();
  closeNotFound();
  await openRoute(route, token);
}

function onLocationChange() {
  if (location.href === getHandledHref()) return;
  setHandledHref(location.href);
  const token = ++navigationToken;
  void handlePopState(token);
}
window.addEventListener("popstate", onLocationChange);
window.addEventListener("hashchange", onLocationChange);

async function openDroppedFile(items, files, fsa) {
  let handle = null;
  let name = "";
  let handles = [];
  try {
    const handlePromises = fsa ? items.map((item) => item.getAsFileSystemHandle()) : [];
    handles = fsa ? await Promise.all(handlePromises) : [];
  } catch {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  const count = fsa ? handles.length : files.length;
  if (count > 1) {
    showWarning("Solte um arquivo por vez");
    return;
  }
  if (count === 0) return;
  if (fsa) {
    handle = handles[0];
    if (!handle || handle.kind !== "file" || !/\.(md|markdown)$/i.test(handle.name)) {
      showWarning("Só arquivos .md ou .markdown");
      return;
    }
    name = handle.name;
  } else {
    if (!/\.(md|markdown)$/i.test(files[0].name)) {
      showWarning("Só arquivos .md ou .markdown");
      return;
    }
    name = files[0].name;
  }

  if (fileHandle === null && view.state.doc.length > 0) {
    const choice = await askUnsaved();
    if (choice === "cancel") return;
    if (choice === "save") downloadCurrent(readOnly && fileName ? fileName : "markdown.md");
  }

  if (fileHandle !== null) {
    const ok = await flushSave();
    if (!ok) return;
  }

  let text;
  if (fsa) {
    const read = await readHandleText(handle);
    if (read.reason === "permission") {
      showWarning("Permissão para salvar negada");
      return;
    }
    if (read.reason === "read") {
      showWarning("Não foi possível abrir o arquivo");
      return;
    }
    text = read.text;
  } else {
    try {
      text = await files[0].text();
    } catch {
      showWarning("Não foi possível abrir o arquivo");
      return;
    }
  }

  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = fsa ? handle : null;
  if (!fsa) setCurrentRoute(null);
  fileName = name;
  readOnly = !fsa;
  const doc = text.replace(/\r\n?/g, "\n");
  openingFile = true;
  try {
    view.setState(EditorState.create({ doc, extensions: editorExtensions }));
  } finally {
    openingFile = false;
  }
  renderOutline();
  renderTasks();
  updateDocCount();
  lastSavedText = doc;
  view.focus();
  showFileStatus(readOnly ? "Somente leitura" : "Salvo");
  if (fsa && (location.protocol === "http:" || location.protocol === "https:")) {
    try {
      await bindHandleToRoute(handle);
    } catch {}
  }
}

window.addEventListener("dragover", (event) => {
  if (!event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
  event.preventDefault();
});

window.addEventListener(
  "drop",
  async (event) => {
    if (!event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    if (dropBusy) return;
    dropBusy = true;
    try {
      const items = [...event.dataTransfer.items];
      const files = [...event.dataTransfer.files];
      const fsa =
        typeof DataTransferItem !== "undefined" &&
        typeof DataTransferItem.prototype.getAsFileSystemHandle === "function";
      await openDroppedFile(items, files, fsa);
    } finally {
      dropBusy = false;
    }
  },
  true,
);

const startupRoute = readStartupRoute();
if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
else if (startupRoute) void openRoute(startupRoute);
