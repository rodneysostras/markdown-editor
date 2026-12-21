import { currentGeneration, state } from "../../app/state.js";
import { applyDocument } from "./documents.js";
import { getPersistence } from "./persistence.js";
import {
  askUnsaved,
  downloadCurrent,
  flushSave,
  hasUnsavedChanges,
  showWarning,
} from "./storage.js";

async function resolveDroppedFile(items, files, fsa) {
  const gen = currentGeneration();
  let handles = [];
  try {
    const handlePromises = fsa
      ? items.map((item) => item.getAsFileSystemHandle())
      : [];
    handles = fsa ? await Promise.all(handlePromises) : [];
  } catch {
    if (gen === currentGeneration()) {
      showWarning("Não foi possível abrir o arquivo");
    }
    return null;
  }
  if (gen !== currentGeneration()) return null;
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
  if (state.frozen) return true;
  if (state.docId === null && hasUnsavedChanges()) {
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
  const gen = currentGeneration();
  const stale = () => gen !== currentGeneration();
  const resolved = await resolveDroppedFile(items, files, fsa);
  if (!resolved || stale()) return;
  if (!(await confirmReplaceCurrent()) || stale()) return;
  if (state.docId !== null && !(await flushSave())) return;
  if (stale()) return;
  let result;
  try {
    result = await getPersistence().importLocalFile({
      file: resolved.file,
      handle: resolved.handle,
    });
  } catch {
    if (!stale()) showWarning("Não foi possível abrir o arquivo");
    return;
  }
  if (stale()) return;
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
}
