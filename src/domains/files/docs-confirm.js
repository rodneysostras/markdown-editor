import { state } from "../../app/state.js";
import { docsDialog } from "./dialog-controls.js";

export function finishDocsDialog(choice) {
  if (!state.docsResolve) return;
  const resolve = state.docsResolve;
  state.docsResolve = null;
  if (docsDialog.open) docsDialog.close();
  resolve(choice);
}

export function askDocsNavigation() {
  return new Promise((resolve) => {
    state.docsResolve = resolve;
    docsDialog.showModal();
  });
}
