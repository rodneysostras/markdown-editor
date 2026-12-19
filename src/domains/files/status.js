import { state } from "../../app/state.js";

const statusEl = document.getElementById("status");

export function showStatus(text, alert = "") {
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
