import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { currentGeneration, state } from "../../app/state.js";
import {
  clearMissingRoute,
  closeInvalidShare,
  closeNotFound,
  closeShareLimit,
} from "./dialog-controls.js";
import { finishDocsDialog } from "./docs-confirm.js";
import { openDroppedFile } from "./drop.js";
import { locateMissingFile } from "./locate.js";
import { downloadCurrent, finishUnsaved, showWarning } from "./storage.js";

function bindDialogButtons() {
  listen(byId("unsaved-cancel"), "click", () => finishUnsaved("cancel"));
  listen(byId("unsaved-save"), "click", () => finishUnsaved("save"));
  listen(byId("unsaved-discard"), "click", () => finishUnsaved("discard"));
  listen(byId("unsaved-dialog"), "cancel", (event) => {
    event.preventDefault();
    finishUnsaved("cancel");
  });
  listen(byId("docs-download"), "click", () => finishDocsDialog("download"));
  listen(byId("docs-continue"), "click", () => finishDocsDialog("continue"));
  listen(byId("docs-cancel"), "click", () => finishDocsDialog("cancel"));
  listen(byId("docs-dialog"), "cancel", (event) => {
    event.preventDefault();
    finishDocsDialog("cancel");
  });
  listen(byId("not-found-dialog"), "close", clearMissingRoute);
  listen(byId("not-found-cancel"), "click", closeNotFound);
  listen(byId("invalid-share-close"), "click", closeInvalidShare);
  listen(byId("share-limit-cancel"), "click", closeShareLimit);
  listen(byId("share-limit-download"), "click", () => {
    closeShareLimit();
    downloadCurrent(state.fileName || "markdown.md");
    showWarning("Download iniciado");
  });
  listen(byId("not-found-locate"), "click", locateMissingFile);
}

function carriesFiles(event) {
  return (
    Boolean(event.dataTransfer) &&
    [...event.dataTransfer.types].includes("Files")
  );
}

async function handleDrop(event) {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (state.dropBusy) return;
  state.dropBusy = true;
  const gen = currentGeneration();
  try {
    const items = [...event.dataTransfer.items];
    const files = [...event.dataTransfer.files];
    const fsa =
      typeof DataTransferItem !== "undefined" &&
      typeof DataTransferItem.prototype.getAsFileSystemHandle === "function";
    await openDroppedFile(items, files, fsa);
  } finally {
    if (gen === currentGeneration()) state.dropBusy = false;
  }
}

function handleDragOver(event) {
  if (!carriesFiles(event)) return;
  event.preventDefault();
}

export function initDialogs() {
  bindDialogButtons();
  listen(getRoot(), "dragover", handleDragOver);
  listen(getRoot(), "drop", handleDrop, true);
}
