import { byId } from "../../app/dom.js";
import { emit } from "../../app/events.js";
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

const SAVE_STATUS = {
  "Salvando…": "saving",
  Salvo: "saved",
  "Falha ao salvar": "failed",
  "Somente leitura": "readonly",
};

export function showFileStatus(status) {
  state.currentFileStatus = `${state.fileName} · ${status}`;
  state.currentStatusAlert = "";
  showStatus(state.currentFileStatus);
  emit("save-status", {
    status: SAVE_STATUS[status] ?? status,
    name: state.fileName,
  });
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
