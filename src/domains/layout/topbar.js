import { byId, getRoot } from "../../app/dom.js";
import { listen } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import { appRouteUrl, sharedRouteForText } from "../files/routes.js";
import { showWarning } from "../files/status.js";

const SHARE_FEEDBACK_MS = 2000;
const SHARE_WARN_URL_LENGTH = 2000;
const SHARE_MAX_URL_LENGTH = 32000;
let shareFeedbackTimer = null;
let copying = false;
let sharing = false;

function clearShareFeedback() {
  if (shareFeedbackTimer !== null) {
    clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = null;
  }
  const shareButtonEl = byId("share");
  shareButtonEl.classList.remove("copied");
  shareButtonEl.removeAttribute("aria-describedby");
  byId("share-tooltip").hidden = true;
}

function showShareFeedback() {
  clearShareFeedback();
  const shareButtonEl = byId("share");
  const shareTooltip = byId("share-tooltip");
  const rect = shareButtonEl.getBoundingClientRect();
  const rootRect = getRoot().getBoundingClientRect();
  shareTooltip.style.top = `${rect.bottom - rootRect.top + 6}px`;
  shareTooltip.style.right = `${Math.max(8, rootRect.right - rect.right)}px`;
  shareTooltip.hidden = false;
  shareButtonEl.classList.add("copied");
  shareButtonEl.setAttribute("aria-describedby", "share-tooltip");
  shareFeedbackTimer = setTimeout(clearShareFeedback, SHARE_FEEDBACK_MS);
}

async function copyDocument() {
  if (copying) return;
  copying = true;
  const copyButtonEl = byId("copy");
  try {
    await navigator.clipboard.writeText(state.view.state.doc.toString());
    copyButtonEl.textContent = "Copiado";
  } catch {
    copyButtonEl.textContent = "Não foi possível copiar";
  }
  setTimeout(() => {
    copyButtonEl.textContent = "Copiar markdown";
    copying = false;
  }, 1500);
}

async function shareDocument() {
  if (sharing) return;
  clearShareFeedback();
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    showWarning("Compartilhar link requer abrir o editor por HTTP(S)");
    return;
  }
  sharing = true;
  try {
    const url = appRouteUrl(
      sharedRouteForText(state.view.state.doc.toString()),
    );
    if (url.length > SHARE_MAX_URL_LENGTH) {
      const shareLimitDialog = byId("share-limit-dialog");
      if (!shareLimitDialog.open) shareLimitDialog.showModal();
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      showWarning("Não foi possível copiar o link");
      return;
    }
    showWarning(
      url.length > SHARE_WARN_URL_LENGTH
        ? "Link copiado · pode falhar em alguns apps"
        : "Link copiado",
    );
    showShareFeedback();
  } finally {
    sharing = false;
  }
}

export function initTopbar() {
  listen(byId("copy"), "click", copyDocument);
  listen(byId("share"), "click", shareDocument);
}
