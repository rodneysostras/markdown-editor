import { listen } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import { updateDocCount } from "../layout/layout.js";
import { renderOutline } from "../outline/outline.js";
import { renderTasks } from "../tasks/tasks.js";
import { flushSave, scheduleSave } from "./autosave.js";
import {
  closeInvalidShare,
  closeNotFound,
  closeShareLimit,
  openInvalidShare,
  openNotFound,
} from "./dialog-controls.js";
import { getHandle, readHandleText } from "./handles.js";
import {
  appRouteUrl,
  decodeSharedRoute,
  getCurrentRoute,
  getHandledHref,
  isSharedRoute,
  routeFromHash,
  setCurrentRoute,
  setHandledHref,
  setHistoryUrl,
} from "./routes.js";
import {
  cancelSaveTimer,
  loadEditorDocument,
  resetToEmptyDocument,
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

export function applyRouteDocument(handle, route, text) {
  cancelSaveTimer();
  state.saveDirty = false;
  state.lastWriteFailed = false;
  state.fileHandle = handle;
  state.fileName = handle.name;
  state.readOnly = false;
  setCurrentRoute(route);
  loadEditorDocument(text);
  showFileStatus("Salvo");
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
  state.fileHandle = null;
  state.fileName = "";
  state.readOnly = true;
  setCurrentRoute(route);
  loadEditorDocument(text);
  showSharedStatus();
}

export function openSharedRoute(route) {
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

export async function openRoute(route, token = state.navigationToken) {
  const handle = await getHandle(route);
  if (token !== state.navigationToken) return false;
  if (!handle) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  const read = await readHandleText(handle);
  if (token !== state.navigationToken) return false;
  if (read.text === null) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  applyRouteDocument(handle, route, read.text);
  return true;
}

export function restoreRouteUrl() {
  const route = getCurrentRoute();
  if (!route) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  setHistoryUrl(appRouteUrl(route));
}

export async function handlePopState(token) {
  const route = routeFromHash();
  if (route && route === getCurrentRoute()) return;
  if (state.fileHandle && !state.readOnly) {
    const ok = await flushSave();
    if (token !== state.navigationToken) return;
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

export function onLocationChange() {
  if (location.href === getHandledHref()) return;
  setHandledHref(location.href);
  const token = ++state.navigationToken;
  void handlePopState(token);
}

export function initDocuments() {
  listen(window, "popstate", onLocationChange);
  listen(window, "hashchange", onLocationChange);
}

export function onDocumentChange() {
  renderOutline();
  renderTasks();
  updateDocCount();
  if (state.openingFile) return;
  if (state.fileHandle) scheduleSave();
  else if (isSharedRoute(getCurrentRoute())) showSharedStatus();
}
