import { byId } from "../../app/dom.js";
import { state } from "../../app/state.js";

export function finishDocsDialog(choice) {
  if (!state.docsResolve) return;
  const resolve = state.docsResolve;
  state.docsResolve = null;
  const dialog = byId("docs-dialog");
  if (dialog.open) dialog.close();
  resolve(choice);
}

export function askDocsNavigation() {
  return new Promise((resolve) => {
    state.docsResolve = resolve;
    byId("docs-dialog").showModal();
  });
}
