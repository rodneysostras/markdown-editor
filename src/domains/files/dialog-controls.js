import { byId } from "../../app/dom.js";
import { state } from "../../app/state.js";

export function openInvalidShare() {
  const dialog = byId("invalid-share-dialog");
  if (!dialog.open) dialog.showModal();
}

export function closeInvalidShare() {
  const dialog = byId("invalid-share-dialog");
  if (dialog.open) dialog.close();
}

export function closeShareLimit() {
  const dialog = byId("share-limit-dialog");
  if (dialog.open) dialog.close();
}

export function openNotFound(route) {
  state.missingRoute = route;
  const dialog = byId("not-found-dialog");
  if (!dialog.open) dialog.showModal();
}

export function closeNotFound() {
  state.missingRoute = null;
  const dialog = byId("not-found-dialog");
  if (dialog.open) dialog.close();
}

export function clearMissingRoute() {
  state.missingRoute = null;
}

export function isDialogOpen() {
  return (
    byId("unsaved-dialog").open ||
    byId("docs-dialog").open ||
    byId("not-found-dialog").open ||
    byId("invalid-share-dialog").open ||
    byId("share-limit-dialog").open
  );
}
