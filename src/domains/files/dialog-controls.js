import { state } from "../../app/state.js";

export const unsavedDialog = document.getElementById("unsaved-dialog");
export const docsDialog = document.getElementById("docs-dialog");
export const notFoundDialog = document.getElementById("not-found-dialog");
const invalidShareDialog = document.getElementById("invalid-share-dialog");
const shareLimitDialog = document.getElementById("share-limit-dialog");

export function openInvalidShare() {
  if (!invalidShareDialog.open) invalidShareDialog.showModal();
}

export function closeInvalidShare() {
  if (invalidShareDialog.open) invalidShareDialog.close();
}

export function closeShareLimit() {
  if (shareLimitDialog.open) shareLimitDialog.close();
}

export function openNotFound(route) {
  state.missingRoute = route;
  if (!notFoundDialog.open) notFoundDialog.showModal();
}

export function closeNotFound() {
  state.missingRoute = null;
  if (notFoundDialog.open) notFoundDialog.close();
}

export function clearMissingRoute() {
  state.missingRoute = null;
}

export function isDialogOpen() {
  return (
    unsavedDialog.open ||
    docsDialog.open ||
    notFoundDialog.open ||
    invalidShareDialog.open ||
    shareLimitDialog.open
  );
}
