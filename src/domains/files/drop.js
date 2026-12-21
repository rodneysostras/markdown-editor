import { state } from "../../app/state.js";
import { applyDocument } from "./documents.js";
import { getPersistence } from "./persistence.js";
import { appRouteUrl, setCurrentRoute, setHistoryUrl } from "./routes.js";
import {
  askUnsaved,
  downloadCurrent,
  flushSave,
  showWarning,
} from "./storage.js";

async function resolveDroppedFile(items, files, fsa) {
  let handles = [];
  try {
    const handlePromises = fsa
      ? items.map((item) => item.getAsFileSystemHandle())
      : [];
    handles = fsa ? await Promise.all(handlePromises) : [];
  } catch {
    showWarning("Não foi possível abrir o arquivo");
    return null;
  }
  const count = fsa ? handles.length : files.length;
  if (count > 1) {
    showWarning("Solte um arquivo por vez");
    return null;
  }
  if (count === 0) return null;
  if (fsa) {
    const handle = handles[0];
    if (handle?.kind !== "file" || !/\.(md|markdown)$/i.test(handle.name)) {
      showWarning("Só arquivos .md ou .markdown");
      return null;
    }
    return { file: null, handle };
  }
  const file = files[0];
  if (!/\.(md|markdown)$/i.test(file.name)) {
    showWarning("Só arquivos .md ou .markdown");
    return null;
  }
  return { file, handle: null };
}

async function confirmReplaceCurrent() {
  if (state.docId === null && state.view.state.doc.length > 0) {
    const choice = await askUnsaved();
    if (choice === "cancel") return false;
    if (choice === "save") {
      downloadCurrent(
        state.readOnly && state.fileName ? state.fileName : "markdown.md",
      );
    }
  }
  return true;
}

export async function openDroppedFile(items, files, fsa) {
  const resolved = await resolveDroppedFile(items, files, fsa);
  if (!resolved) return;
  if (!(await confirmReplaceCurrent())) return;
  if (state.docId !== null && !(await flushSave())) return;
  const result = await getPersistence().importLocalFile({
    file: resolved.file,
    handle: resolved.handle,
  });
  if (result.reason === "permission") {
    showWarning("Permissão para salvar negada");
    return;
  }
  const doc = result.document;
  if (!doc) {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  applyDocument(doc);
  if (
    doc.id &&
    (location.protocol === "http:" || location.protocol === "https:")
  ) {
    setHistoryUrl(appRouteUrl(doc.id), "push");
    setCurrentRoute(doc.id);
  }
}
