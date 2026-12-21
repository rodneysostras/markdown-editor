import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { currentGeneration, state } from "../../app/state.js";
import { downloadCurrent } from "./download.js";
import { getPersistence } from "./persistence.js";
import { cancelSaveTimer, showFileStatus, showWarning } from "./status.js";

export function scheduleSave() {
  if (!state.docId || state.readOnly) return;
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

export function runWrites() {
  if (state.writeLoop) return state.writeLoop;
  const gen = currentGeneration();
  const loop = (async () => {
    while (state.saveDirty && state.docId && gen === currentGeneration()) {
      state.saveDirty = false;
      const docId = state.docId;
      const text = state.view.state.doc.toString();
      let saved = false;
      try {
        saved = await getPersistence().save(
          { id: docId, name: state.fileName, readOnly: false },
          text,
        );
      } catch {
        saved = false;
      }
      if (gen !== currentGeneration()) break;
      if (!saved) {
        if (docId !== state.docId) continue;
        state.lastWriteFailed = true;
        state.saveDirty = false;
        showFileStatus("Falha ao salvar");
        break;
      }
      if (docId !== state.docId) continue;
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
    if (gen === currentGeneration()) state.writeLoop = null;
  });
  return state.writeLoop;
}

function documentMatchesSaved() {
  return (
    state.view?.state.doc.toString() === state.lastSavedText &&
    !state.lastWriteFailed
  );
}

export async function flushSave() {
  const gen = currentGeneration();
  if (!state.docId || state.readOnly) return false;
  if (state.saveTimer !== null) {
    cancelSaveTimer();
    state.saveDirty = true;
  }
  let retriedAfterFailure = false;
  while (
    gen === currentGeneration() &&
    state.docId &&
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
    if (gen !== currentGeneration()) return false;
    if (state.saveTimer !== null) {
      cancelSaveTimer();
      state.saveDirty = true;
    }
  }
  return gen === currentGeneration() && documentMatchesSaved();
}

function nothingPending() {
  return (
    state.saveTimer === null &&
    state.writeLoop === null &&
    !state.saveDirty &&
    state.view?.state.doc.toString() === state.lastSavedText &&
    !state.lastWriteFailed
  );
}

function saveSettled() {
  return (
    state.view?.state.doc.toString() === state.lastSavedText &&
    state.writeLoop === null &&
    !state.saveDirty &&
    state.saveTimer === null
  );
}

export async function saveNow() {
  const gen = currentGeneration();
  if (state.docId !== null && !state.readOnly) {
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
        if (gen === currentGeneration()) state.savingPromise = null;
      });
    }
    await state.savingPromise;
    if (gen !== currentGeneration()) return;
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
