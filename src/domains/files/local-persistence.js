import {
  getHandle,
  persistHandle,
  readHandleText,
  removeHandle,
  routeForHandle,
} from "./handles.js";

const MARKDOWN_NAME = /\.(md|markdown)$/i;

async function writeHandleText(handle, text) {
  let writable = null;
  try {
    writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return true;
  } catch {
    if (writable) {
      try {
        await writable.abort?.();
      } catch {}
    }
    return false;
  }
}

async function pickSaveHandle(name) {
  if (typeof window.showSaveFilePicker !== "function") return null;
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [
        {
          description: "Markdown",
          accept: { "text/markdown": [".md", ".markdown"] },
        },
      ],
    });
    return handle?.kind === "file" ? handle : null;
  } catch {
    return null;
  }
}

async function importHandle(handles, handle, preferredId) {
  const read = await readHandleText(handle);
  if (read.text === null) {
    return { document: null, reason: read.reason ?? "read" };
  }
  const id = await routeForHandle(handle, preferredId);
  if (!id) return { document: null, reason: "read" };
  await persistHandle(id, handle);
  handles.set(id, handle);
  return {
    document: { id, name: handle.name, text: read.text, readOnly: false },
    reason: null,
  };
}

async function importFile(file) {
  try {
    const text = await file.text();
    return {
      document: { id: null, name: file.name, text, readOnly: true },
      reason: null,
    };
  } catch {
    return { document: null, reason: "read" };
  }
}

export function createLocalPersistence() {
  const handles = new Map();

  async function resolveHandle(id) {
    if (!id) return null;
    return handles.get(id) ?? (await getHandle(id));
  }

  return {
    async open(id) {
      const handle = await resolveHandle(id);
      if (!handle) return null;
      const read = await readHandleText(handle);
      if (read.text === null) return null;
      return { id, name: handle.name, text: read.text, readOnly: false };
    },

    async create({ name = "markdown.md", text = "" } = {}) {
      if (!MARKDOWN_NAME.test(name)) return null;
      const handle = await pickSaveHandle(name);
      if (!handle) return null;
      const id = await routeForHandle(handle);
      if (!id) return null;
      await persistHandle(id, handle);
      handles.set(id, handle);
      if (!(await writeHandleText(handle, text))) return null;
      return { id, name: handle.name, text, readOnly: false };
    },

    async save(doc, text) {
      const handle = await resolveHandle(doc?.id);
      if (!handle) return false;
      return writeHandleText(handle, text);
    },

    async remove(id) {
      handles.delete(id);
      return removeHandle(id);
    },

    async importLocalFile({
      file = null,
      handle = null,
      preferredId = null,
    } = {}) {
      if (handle) return importHandle(handles, handle, preferredId);
      if (file) return importFile(file);
      return { document: null, reason: "read" };
    },
  };
}

export const localPersistence = createLocalPersistence();
