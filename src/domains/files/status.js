import { byId } from "../../app/dom.js";
import { state } from "../../app/state.js";

export function showStatus(text, alert = "") {
  const statusEl = byId("status");
  if (state.warningTimer !== null) {
    clearTimeout(state.warningTimer);
    state.warningTimer = null;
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

export function showFileStatus(status) {
  state.currentFileStatus = `${state.fileName} · ${status}`;
  state.currentStatusAlert = "";
  showStatus(state.currentFileStatus);
}

export function showWarning(text) {
  showStatus(text);
  state.warningTimer = setTimeout(() => {
    state.warningTimer = null;
    showStatus(state.currentFileStatus, state.currentStatusAlert);
  }, 3000);
}

export function cancelSaveTimer() {
  if (state.saveTimer !== null) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
  }
  state.saveToken++;
}
