import { state } from "../../app/state.js";
import {
  clearMissingRoute,
  closeInvalidShare,
  closeNotFound,
  closeShareLimit,
  docsDialog,
  notFoundDialog,
  unsavedDialog,
} from "./dialog-controls.js";
import { finishDocsDialog } from "./docs-confirm.js";
import { openDroppedFile } from "./drop.js";
import { locateMissingFile } from "./locate.js";
import { downloadCurrent, finishUnsaved, showWarning } from "./storage.js";

function bindDialogButtons() {
  document
    .getElementById("unsaved-cancel")
    .addEventListener("click", () => finishUnsaved("cancel"));
  document
    .getElementById("unsaved-save")
    .addEventListener("click", () => finishUnsaved("save"));
  document
    .getElementById("unsaved-discard")
    .addEventListener("click", () => finishUnsaved("discard"));
  unsavedDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finishUnsaved("cancel");
  });
  document
    .getElementById("docs-download")
    .addEventListener("click", () => finishDocsDialog("download"));
  document
    .getElementById("docs-continue")
    .addEventListener("click", () => finishDocsDialog("continue"));
  document
    .getElementById("docs-cancel")
    .addEventListener("click", () => finishDocsDialog("cancel"));
  docsDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finishDocsDialog("cancel");
  });
  notFoundDialog.addEventListener("close", clearMissingRoute);
  document
    .getElementById("not-found-cancel")
    .addEventListener("click", closeNotFound);
  document
    .getElementById("invalid-share-close")
    .addEventListener("click", closeInvalidShare);
  document
    .getElementById("share-limit-cancel")
    .addEventListener("click", closeShareLimit);
  document
    .getElementById("share-limit-download")
    .addEventListener("click", () => {
      closeShareLimit();
      downloadCurrent(state.fileName || "markdown.md");
      showWarning("Download iniciado");
    });
  document
    .getElementById("not-found-locate")
    .addEventListener("click", locateMissingFile);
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
  try {
    const items = [...event.dataTransfer.items];
    const files = [...event.dataTransfer.files];
    const fsa =
      typeof DataTransferItem !== "undefined" &&
      typeof DataTransferItem.prototype.getAsFileSystemHandle === "function";
    await openDroppedFile(items, files, fsa);
  } finally {
    state.dropBusy = false;
  }
}

function handleDragOver(event) {
  if (!carriesFiles(event)) return;
  event.preventDefault();
}

export function initDialogs() {
  bindDialogButtons();
  window.addEventListener("dragover", handleDragOver);
  window.addEventListener("drop", handleDrop, true);
}
