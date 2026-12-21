import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import { downloadCurrent } from "./download.js";
import { cancelSaveTimer, showFileStatus, showWarning } from "./status.js";

export function scheduleSave() {
  if (!state.fileHandle || state.readOnly) return;
  showFileStatus("Salvando…");
  cancelSaveTimer();
  const token = state.saveToken;
  state.saveTimer = setTimeout(() => {
    state.saveTimer = null;
    if (token !== state.saveToken) return;
    state.saveDirty = true;
    void runWrites();
  }, 500);
}

async function writeHandleText(handle, text) {
  let w = null;
  try {
    w = await handle.createWritable();
    await w.write(text);
    await w.close();
    return true;
  } catch {
    if (w) {
      try {
        await w.abort?.();
      } catch {}
    }
    return false;
  }
}

export function runWrites() {
  if (state.writeLoop) return state.writeLoop;
  const loop = (async () => {
    while (state.saveDirty && state.fileHandle) {
      state.saveDirty = false;
      const handle = state.fileHandle;
      const text = state.view.state.doc.toString();
      if (!(await writeHandleText(handle, text))) {
        if (handle !== state.fileHandle) continue;
        state.lastWriteFailed = true;
        state.saveDirty = false;
        showFileStatus("Falha ao salvar");
        break;
      }
      if (handle !== state.fileHandle) continue;
      state.lastSavedText = text;
      state.lastWriteFailed = false;
      if (
        state.saveDirty ||
        state.saveTimer !== null ||
        state.view.state.doc.toString() !== text
      ) {
        showFileStatus("Salvando…");
      } else {
        showFileStatus("Salvo");
      }
    }
  })();
  state.writeLoop = loop.finally(() => {
    state.writeLoop = null;
  });
  return state.writeLoop;
}

function documentMatchesSaved() {
  return (
    state.view.state.doc.toString() === state.lastSavedText &&
    !state.lastWriteFailed
  );
}

export async function flushSave() {
  if (!state.fileHandle || state.readOnly) return false;
  if (state.saveTimer !== null) {
    cancelSaveTimer();
    state.saveDirty = true;
  }
  let retriedAfterFailure = false;
  while (
    state.fileHandle &&
    (state.saveDirty ||
      state.writeLoop !== null ||
      !documentMatchesSaved() ||
      state.saveTimer !== null)
  ) {
    if (state.writeLoop) {
      await state.writeLoop;
    } else {
      if (
        state.lastWriteFailed &&
        !state.saveDirty &&
        state.saveTimer === null
      ) {
        if (
          retriedAfterFailure ||
          state.view.state.doc.toString() === state.lastSavedText
        )
          break;
        retriedAfterFailure = true;
        state.saveDirty = true;
      }
      await runWrites();
    }
    if (state.saveTimer !== null) {
      cancelSaveTimer();
      state.saveDirty = true;
    }
  }
  return documentMatchesSaved();
}

function nothingPending() {
  return (
    state.saveTimer === null &&
    state.writeLoop === null &&
    !state.saveDirty &&
    state.view.state.doc.toString() === state.lastSavedText &&
    !state.lastWriteFailed
  );
}

function saveSettled() {
  return (
    state.view.state.doc.toString() === state.lastSavedText &&
    state.writeLoop === null &&
    !state.saveDirty &&
    state.saveTimer === null
  );
}

export async function saveNow() {
  if (state.fileHandle !== null && !state.readOnly) {
    if (nothingPending()) {
      showFileStatus("Salvo");
      return;
    }
    if (state.saveTimer !== null) {
      cancelSaveTimer();
      state.saveDirty = true;
    }
    showFileStatus("Salvando…");
    if (!state.savingPromise) {
      state.savingPromise = flushSave().finally(() => {
        state.savingPromise = null;
      });
    }
    await state.savingPromise;
    if (saveSettled()) {
      state.lastWriteFailed = false;
      showFileStatus("Salvo");
    }
    return;
  }
  downloadCurrent(
    state.readOnly && state.fileName ? state.fileName : "markdown.md",
  );
  showWarning("Download iniciado");
}

function handleSaveKeydown(event) {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.shiftKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  if (event.repeat || byId("unsaved-dialog").open) return;
  void saveNow();
}

export function initStorage() {
  listen(getRoot(), "keydown", handleSaveKeydown);
  listen(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushSave();
  });
  listen(window, "pagehide", () => {
    void flushSave();
  });
}
