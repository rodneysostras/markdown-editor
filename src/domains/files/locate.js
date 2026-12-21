import { state } from "../../app/state.js";
import { applyDocument, closeNotFound } from "./documents.js";
import { getPersistence } from "./persistence.js";
import {
  appRouteUrl,
  localRouteForName,
  routeFromHash,
  setCurrentRoute,
  setHistoryUrl,
} from "./routes.js";
import { showWarning } from "./storage.js";

async function pickLocalHandle() {
  if (typeof window.showOpenFilePicker !== "function") {
    showWarning("Localizar arquivo não é suportado neste navegador");
    return null;
  }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: "Markdown",
          accept: { "text/markdown": [".md", ".markdown"] },
        },
      ],
    });
  } catch (error) {
    if (error?.name === "AbortError") return null;
    showWarning("Não foi possível abrir o arquivo");
    return null;
  }
  if (handle?.kind !== "file" || !localRouteForName(handle.name)) {
    showWarning("Só arquivos .md ou .markdown");
    return null;
  }
  return handle;
}

export async function locateMissingFile() {
  const route = state.missingRoute ?? routeFromHash();
  if (!route) {
    closeNotFound();
    return;
  }
  const handle = await pickLocalHandle();
  if (!handle) return;
  const sameName = localRouteForName(handle.name) === route;
  const result = await getPersistence().importLocalFile({
    handle,
    preferredId: sameName ? route : null,
  });
  const doc = result.document;
  if (!doc) {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  closeNotFound();
  applyDocument(doc);
  if (
    doc.id &&
    (location.protocol === "http:" || location.protocol === "https:")
  ) {
    setHistoryUrl(appRouteUrl(doc.id), "push");
    setCurrentRoute(doc.id);
  }
}
