import { mountMarkdownEditor } from "markdown-editor/app";
import { assertPersistence } from "markdown-editor/storage";
import { localPersistence } from "markdown-editor/storage/local";

window.__localPersistence = localPersistence;
window.__calls = [];
window.__hooks = {};
const docs = new Map();
let nextId = 1;

const persistence = {
  async open(id) {
    window.__calls.push({ op: "open", id });
    const doc = docs.get(id);
    return doc ? { ...doc } : null;
  },
  async create({ name = "markdown.md", text = "" } = {}) {
    window.__calls.push({ op: "create", name, text });
    const id = `doc-${nextId++}`;
    const doc = { id, name, text, readOnly: false };
    docs.set(id, doc);
    return { ...doc };
  },
  async save(doc, text) {
    window.__calls.push({ op: "save", id: doc.id, name: doc.name, text });
    if (window.__hooks.save) await window.__hooks.save();
    const stored = docs.get(doc.id);
    if (!stored) return false;
    stored.text = text;
    return true;
  },
  async remove(id) {
    window.__calls.push({ op: "remove", id });
    return docs.delete(id);
  },
  async importLocalFile({ file = null } = {}) {
    window.__calls.push({ op: "importLocalFile" });
    if (window.__hooks.importLocalFile) await window.__hooks.importLocalFile();
    if (!file) return { document: null, reason: "read" };
    const text = await file.text();
    return {
      document: { id: null, name: file.name, text, readOnly: true },
      reason: null,
    };
  },
};

window.__events = [];

function record(event) {
  return (payload) => window.__events.push({ type: event, payload });
}

window.__mount = function mount() {
  const editor = mountMarkdownEditor(document.getElementById("host-root"), {
    persistence: assertPersistence(persistence),
  });
  editor.on("document-open", record("document-open"));
  editor.on("document-change", record("document-change"));
  editor.on("save-status", record("save-status"));
  return editor;
};

window.__editor = window.__mount();
