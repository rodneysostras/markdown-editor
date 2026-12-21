import { byId, getRoot } from "../../app/dom.js";
import { listen, onCleanup } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import { askDocsNavigation } from "../files/docs-confirm.js";
import { downloadCurrent } from "../files/download.js";
import {
  appRouteUrl,
  getCurrentRoute,
  isDocsRoute,
  sharedRouteForText,
} from "../files/routes.js";
import { showWarning } from "../files/status.js";
import { hasUnsavedChanges } from "../files/storage.js";

const SHARE_FEEDBACK_MS = 2000;
const SHARE_WARN_URL_LENGTH = 2000;
const SHARE_MAX_URL_LENGTH = 32000;
let shareFeedbackTimer = null;
let copyFeedbackTimer = null;
let copying = false;
let sharing = false;
let generation = 0;

function resetTimers() {
  generation++;
  if (shareFeedbackTimer !== null) {
    clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = null;
  }
  if (copyFeedbackTimer !== null) {
    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = null;
  }
  copying = false;
  sharing = false;
}

function clearShareFeedback() {
  if (shareFeedbackTimer !== null) {
    clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = null;
  }
  const shareButtonEl = getRoot().querySelector("#share");
  if (!shareButtonEl) return;
  shareButtonEl.classList.remove("copied");
  shareButtonEl.removeAttribute("aria-describedby");
  const shareTooltip = getRoot().querySelector("#share-tooltip");
  if (shareTooltip) shareTooltip.hidden = true;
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
  const token = generation;
  const copyButtonEl = byId("copy");
  let label = "Copiar markdown";
  try {
    await navigator.clipboard.writeText(state.view.state.doc.toString());
    label = "Copiado";
  } catch {
    label = "Não foi possível copiar";
  }
  if (token !== generation) return;
  copyButtonEl.textContent = label;
  if (copyFeedbackTimer !== null) clearTimeout(copyFeedbackTimer);
  copyFeedbackTimer = setTimeout(() => {
    copyFeedbackTimer = null;
    const button = getRoot().querySelector("#copy");
    if (button) button.textContent = "Copiar markdown";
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
  const token = generation;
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
      if (token === generation) showWarning("Não foi possível copiar o link");
      return;
    }
    if (token !== generation) return;
    showWarning(
      url.length > SHARE_WARN_URL_LENGTH
        ? "Link copiado · pode falhar em alguns apps"
        : "Link copiado",
    );
    showShareFeedback();
  } finally {
    if (token === generation) sharing = false;
  }
}

async function openDocs(event) {
  if (
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  if (isDocsRoute(getCurrentRoute())) return;
  if (state.docId !== null || !hasUnsavedChanges()) return;
  event.preventDefault();
  if (state.docsResolve) return;
  const choice = await askDocsNavigation();
  if (choice === "cancel") return;
  if (choice === "download") {
    downloadCurrent(state.fileName || "markdown.md");
    showWarning("Download iniciado");
  }
  location.assign(byId("docs-link").href);
}

export function initTopbar({ shareLinks = false } = {}) {
  resetTimers();
  listen(byId("copy"), "click", copyDocument);
  const shareButtonEl = byId("share");
  shareButtonEl.hidden = !shareLinks;
  if (shareLinks) listen(shareButtonEl, "click", shareDocument);
  const docsLinkEl = byId("docs-link");
  docsLinkEl.hidden = !shareLinks;
  if (shareLinks) listen(docsLinkEl, "click", openDocs);
  onCleanup(resetTimers);
}
