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

const copyButtonEl = document.getElementById("copy");
const docsLinkEl = document.getElementById("docs-link");
const shareButtonEl = document.getElementById("share");
const shareTooltip = document.getElementById("share-tooltip");
const shareLimitDialog = document.getElementById("share-limit-dialog");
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
  shareButtonEl.classList.remove("copied");
  shareButtonEl.removeAttribute("aria-describedby");
  shareTooltip.hidden = true;
}

function showShareFeedback() {
  clearShareFeedback();
  const rect = shareButtonEl.getBoundingClientRect();
  shareTooltip.style.top = `${rect.bottom + 6}px`;
  shareTooltip.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
  shareTooltip.hidden = false;
  shareButtonEl.classList.add("copied");
  shareButtonEl.setAttribute("aria-describedby", "share-tooltip");
  shareFeedbackTimer = setTimeout(clearShareFeedback, SHARE_FEEDBACK_MS);
}

async function copyDocument() {
  if (copying) return;
  copying = true;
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
  if (state.fileHandle !== null || !hasUnsavedChanges()) return;
  event.preventDefault();
  if (state.docsResolve) return;
  const choice = await askDocsNavigation();
  if (choice === "cancel") return;
  if (choice === "download") {
    downloadCurrent(state.fileName || "markdown.md");
    showWarning("Download iniciado");
  }
  location.assign(docsLinkEl.href);
}

export function initTopbar() {
  copyButtonEl.addEventListener("click", copyDocument);
  shareButtonEl.addEventListener("click", shareDocument);
  docsLinkEl.addEventListener("click", openDocs);
}
