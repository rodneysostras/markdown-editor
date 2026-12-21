import { currentGeneration, state } from "../../app/state.js";
import { applyDocument, closeNotFound } from "./documents.js";
import { getPersistence } from "./persistence.js";
import { localRouteForName, routeFromHash } from "./routes.js";
import { showWarning } from "./storage.js";

async function pickLocalHandle() {
  const gen = currentGeneration();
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
    if (gen === currentGeneration()) {
      showWarning("Não foi possível abrir o arquivo");
    }
    return null;
  }
  if (gen !== currentGeneration()) return null;
  if (handle?.kind !== "file" || !localRouteForName(handle.name)) {
    showWarning("Só arquivos .md ou .markdown");
    return null;
  }
  return handle;
}

export async function locateMissingFile() {
  const gen = currentGeneration();
  const stale = () => gen !== currentGeneration();
  const route = state.missingRoute ?? routeFromHash();
  if (!route) {
    closeNotFound();
    return;
  }
  const handle = await pickLocalHandle();
  if (!handle || stale()) return;
  const sameName = localRouteForName(handle.name) === route;
  let result;
  try {
    result = await getPersistence().importLocalFile({
      handle,
      preferredId: sameName ? route : null,
    });
  } catch {
    if (!stale()) showWarning("Não foi possível abrir o arquivo");
    return;
  }
  if (stale()) return;
  const doc = result.document;
  if (!doc) {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  closeNotFound();
  applyDocument(doc);
}
