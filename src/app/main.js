import { EditorView, keymap, WidgetType, Decoration } from "@codemirror/view";
import { EditorState, StateField, StateEffect } from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { history, defaultKeymap, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import LZString from "lz-string";
import "./app.css";
import "./pwa.js";

const setEditorFocused = StateEffect.define();
const refreshPreview = StateEffect.define();
const freezePreviewRefresh = StateEffect.define();
let pointerDown = false;
window.addEventListener("pointerdown", () => { pointerDown = true; }, true);
window.addEventListener("pointerup", () => { pointerDown = false; }, true);
window.addEventListener("pointercancel", () => { pointerDown = false; }, true);
window.addEventListener("blur", () => { pointerDown = false; });
const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs";
let mermaidPromise = null;
let lastMermaidTheme = null;
let mermaidSeq = 0;
let mermaidEpoch = 0;
let currentRoute = null;

function localRouteForName(name) {
  if (typeof name !== "string" || name === "." || name === "..") return null;
  if (!/\.(md|markdown)$/i.test(name)) return null;
  if (/[\/\\\u0000-\u001f]/.test(name)) return null;
  return "local/" + encodeURIComponent(name);
}

function appRouteUrl(route) {
  return new URL("#/" + route, document.baseURI).href;
}

function setHistoryUrl(url, history = "push") {
  if (url !== location.href) {
    window.history[history === "replace" ? "replaceState" : "pushState"](null, "", url);
  }
  handledHref = location.href;
}

function isLocalRoute(route) {
  if (typeof route !== "string" || !route.startsWith("local/")) return false;
  let name;
  try {
    name = decodeURIComponent(route.slice("local/".length));
  } catch {
    return false;
  }
  return localRouteForName(name) === route;
}

async function openHandleDb() {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open("markdown-editor", 1);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("handles")) {
        db.createObjectStore("handles", { keyPath: "path" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

async function getHandle(route) {
  let db = null;
  try {
    db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      let request;
      try {
        request = db.transaction("handles", "readonly").objectStore("handles").get(route);
      } catch (error) {
        reject(error);
        return;
      }
      request.onsuccess = () => resolve(request.result?.handle ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function persistHandle(route, handle) {
  let db = null;
  try {
    db = await openHandleDb();
    await new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction("handles", "readwrite");
        transaction.objectStore("handles").put({ path: route, handle });
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error("aborted"));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function sameEntry(a, b) {
  try {
    if (a && b && typeof a.isSameEntry === "function") return await a.isSameEntry(b);
  } catch {}
  return false;
}

async function routeForHandle(handle, preferredRoute = null) {
  if (isLocalRoute(preferredRoute)) return preferredRoute;
  if (localRouteForName(handle?.name) === null) return null;
  const extension = /\.(md|markdown)$/i.exec(handle.name)[0];
  const stem = handle.name.slice(0, -extension.length);
  for (let index = 1; ; index++) {
    const name = index === 1 ? handle.name : `${stem}-${index}${extension}`;
    const route = localRouteForName(name);
    if (!route) return null;
    const existing = await getHandle(route);
    if (!existing) return route;
    if (await sameEntry(handle, existing)) return route;
  }
}

async function bindHandleToRoute(handle, { preferredRoute = null, history = "push" } = {}) {
  const route = await routeForHandle(handle, preferredRoute);
  if (!route) return null;
  await persistHandle(route, handle);
  if (location.protocol === "http:" || location.protocol === "https:") {
    setHistoryUrl(appRouteUrl(route), history);
  }
  currentRoute = route;
  return route;
}

async function requestFilePermission(handle) {
  if (!handle) return false;
  try {
    const hasQuery = typeof handle.queryPermission === "function";
    const hasRequest = typeof handle.requestPermission === "function";
    if (!hasQuery && !hasRequest) return true;
    let permission = "granted";
    if (hasQuery) permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission === "prompt" && hasRequest) {
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    return permission === "granted";
  } catch {
    return false;
  }
}

async function readHandleText(handle) {
  if (!(await requestFilePermission(handle))) return { text: null, reason: "permission" };
  try {
    const file = await handle.getFile();
    return { text: await file.text(), reason: null };
  } catch {
    return { text: null, reason: "read" };
  }
}

function routeFromRelativePath(value) {
  if (typeof value !== "string") return null;
  const match = /^local\/([^/]+)$/i.exec(value);
  if (!match) return null;
  let name;
  try {
    name = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return localRouteForName(name);
}

function routeFromHash(hash = location.hash) {
  if (typeof hash !== "string" || !hash.startsWith("#/")) return null;
  const value = hash.slice(2);
  const route = routeFromRelativePath(value);
  if (route) return route;
  if (value.startsWith("shared/")) return value;
  return null;
}

function textChecksum(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function sharedRouteForText(text) {
  return "shared/" + textChecksum(text) + "-" + LZString.compressToEncodedURIComponent(text);
}

function isSharedRoute(route) {
  return typeof route === "string" && route.startsWith("shared/");
}

function decodeSharedRoute(route) {
  if (typeof route !== "string") return null;
  const match = /^shared\/([0-9a-f]{8})-([A-Za-z0-9+$-]*)$/.exec(route);
  if (!match) return null;
  let text;
  try {
    text = LZString.decompressFromEncodedURIComponent(match[2]);
  } catch {
    return null;
  }
  if (typeof text !== "string" || textChecksum(text) !== match[1]) return null;
  return text;
}

function routeFromPathname(pathname) {
  const basePath = new URL("./", document.baseURI).pathname;
  if (typeof pathname !== "string" || !pathname.startsWith(basePath)) return null;
  return routeFromRelativePath(pathname.slice(basePath.length));
}

function readStartupRoute() {
  if (location.protocol !== "http:" && location.protocol !== "https:") return null;
  const hashRoute = routeFromHash();
  if (hashRoute) return hashRoute;
  const file = new URLSearchParams(location.search).get("file");
  if (file !== null) {
    const route = routeFromRelativePath(file);
    if (route) {
      setHistoryUrl(appRouteUrl(route), "replace");
      return route;
    }
  }
  const route = routeFromPathname(location.pathname);
  if (route) {
    setHistoryUrl(appRouteUrl(route), "replace");
    return route;
  }
  return null;
}

const editorFocused = StateField.define({
  create: () => true,
  update: (value, tr) => {
    for (const effect of tr.effects) {
      if (effect.is(setEditorFocused)) return effect.value;
    }
    return value;
  },
});

function selectionTouches(state, from, to, focused = true) {
  if (!focused) return false;
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true;
  }
  return false;
}

function getTree(state) {
  return ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
}

const ALERT_LABELS = { NOTE: "Nota", TIP: "Dica", IMPORTANT: "Importante", WARNING: "Aviso", CAUTION: "Cuidado" };
const ALERT_MARKER_RE = /^ {0,3}>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/i;

function findAlerts(state) {
  const doc = state.doc;
  const alerts = [];
  const cursor = getTree(state).cursor();
  const visit = () => {
    const node = cursor.node;
    if (node.name === "Blockquote" && node.parent?.name === "Document") {
      const firstLine = doc.lineAt(node.from);
      const match = ALERT_MARKER_RE.exec(firstLine.text);
      if (match) {
        const typeUpper = match[1].toUpperCase();
        const lastLineNumber = doc.lineAt(Math.max(node.from, node.to - 1)).number;
        let hasContent = false;
        for (let n = firstLine.number + 1; n <= lastLineNumber; n++) {
          if (doc.line(n).text.replace(/^ {0,3}>[ \t]?/, "").trim() !== "") {
            hasContent = true;
            break;
          }
        }
        if (hasContent) {
          const markerFrom = firstLine.from + firstLine.text.toLowerCase().indexOf("[!");
          alerts.push({
            blockFrom: node.from,
            blockTo: node.to,
            typeUpper,
            typeLower: typeUpper.toLowerCase(),
            label: ALERT_LABELS[typeUpper],
            firstLineFrom: firstLine.from,
            firstLineTo: firstLine.to,
            lastLineFrom: doc.line(lastLineNumber).from,
            markerFrom,
            markerTo: markerFrom + typeUpper.length + 3,
          });
        }
      }
    }
    if (cursor.firstChild()) {
      do {
        visit();
      } while (cursor.nextSibling());
      cursor.parent();
    }
  };
  visit();
  return alerts;
}

class AlertTitleWidget extends WidgetType {
  constructor(typeUpper, label) {
    super();
    this.typeUpper = typeUpper;
    this.label = label;
  }

  eq(other) {
    return other.typeUpper === this.typeUpper && other.label === this.label;
  }

  ignoreEvent() {
    return false;
  }

  toDOM(view) {
    const typeLower = this.typeUpper.toLowerCase();
    const title = document.createElement("span");
    title.className = `cm-alert-title cm-alert-title-${typeLower}`;
    title.addEventListener("click", () => {
      const pos = view.posAtDOM(title);
      if (pos == null) return;
      view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      view.focus();
    });
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "cm-alert-icon");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("d", ALERT_ICON_PATHS[this.typeUpper]);
    svg.appendChild(path);
    title.appendChild(svg);
    title.appendChild(document.createTextNode(this.label));
    return title;
  }
}

const ALERT_ICON_PATHS = {
  NOTE: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 4.1a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3zM7.25 7.25h1.5v4.25h-1.5V7.25z",
  TIP: "M8 1.5a4.75 4.75 0 0 0-2.7 8.65c.35.25.55.65.6 1.1h4.2c.05-.45.25-.85.6-1.1A4.75 4.75 0 0 0 8 1.5zM5.6 12h4.8v1H5.6v-1zM6.7 13.5h2.6a1.3 1.3 0 0 1-2.6 0z",
  IMPORTANT: "M2.5 1.5h1.5v13H2.5zM4 2.5h8.4l-1.9 2.9 1.9 2.9H4z",
  WARNING: "M8 1.3 15 13.9H1L8 1.3zM7.25 5.5h1.5v4.2h-1.5V5.5zM7.25 10.7h1.5v1.6h-1.5v-1.6z",
  CAUTION: "M5.1 1.5h5.8l3.6 3.6v5.8l-3.6 3.6H5.1l-3.6-3.6V5.1zM5 7.1h6v1.8H5z",
};

class ImageWidget extends WidgetType {
  constructor(src, alt) {
    super();
    this.src = src;
    this.alt = alt;
  }

  eq(other) {
    return other.src === this.src && other.alt === this.alt;
  }

  toDOM() {
    const img = document.createElement("img");
    img.className = "cm-image";
    img.src = this.src;
    img.alt = this.alt;
    img.loading = "lazy";
    return img;
  }
}

class BulletWidget extends WidgetType {
  eq(other) {
    return other instanceof BulletWidget;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-bullet";
    span.textContent = "•";
    return span;
  }
}

class HrWidget extends WidgetType {
  eq(other) {
    return other instanceof HrWidget;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-hr";
    return span;
  }
}

class TaskCheckboxWidget extends WidgetType {
  constructor(checked, pos) {
    super();
    this.checked = checked;
    this.pos = pos;
  }

  eq(other) {
    return other.checked === this.checked && other.pos === this.pos;
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "cm-task-checkbox";
    input.setAttribute("aria-label", "Tarefa concluída");
    input.checked = this.checked;
    input.addEventListener("mousedown", (event) => event.preventDefault());
    input.addEventListener("click", () => {
      const pos = view.posAtDOM(input);
      if (pos == null) return;
      const current = view.state.doc.sliceString(pos, pos + 3);
      view.dispatch({ changes: { from: pos, to: pos + 3, insert: current === "[ ]" ? "[x]" : "[ ]" } });
    });
    return input;
  }
}

function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import(MERMAID_URL)
      .then((mod) => mod.default ?? mod)
      .catch((error) => {
        mermaidPromise = null;
        throw error;
      });
  }
  return mermaidPromise;
}

function mermaidTheme() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default";
}

async function ensureMermaid(theme) {
  const mermaid = await loadMermaid();
  if (theme !== lastMermaidTheme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme,
    });
    lastMermaidTheme = theme;
  }
  return mermaid;
}

function buildCodeBlock(info, code) {
  const pre = document.createElement("pre");
  pre.className = "cm-code-block";
  if (info) {
    const lang = document.createElement("span");
    lang.className = "cm-code-lang";
    lang.textContent = info;
    pre.appendChild(lang);
  }
  const codeEl = document.createElement("code");
  codeEl.textContent = code;
  pre.appendChild(codeEl);
  return pre;
}

function revealBlockSource(view, el) {
  const pos = view.posAtDOM(el);
  if (pos != null) {
    view.dispatch({ selection: { anchor: pos + 1 }, scrollIntoView: true });
    view.focus();
  }
}

async function renderMermaidInto(wrap, code, epoch, info) {
  try {
    const mermaid = await ensureMermaid(mermaidTheme());
    const id = `cm-mermaid-${++mermaidSeq}`;
    const res = await mermaid.render(id, code);
    const svg = typeof res === "string" ? res : res?.svg;
    const parsed = new DOMParser().parseFromString(String(svg), "image/svg+xml");
    const svgEl = parsed.documentElement;
    if (!svgEl || svgEl.nodeName.toLowerCase() !== "svg" || parsed.querySelector("parsererror")) {
      throw new Error("invalid svg");
    }
    if (!wrap.isConnected || epoch !== mermaidEpoch) return;
    wrap.replaceChildren(document.importNode(svgEl, true));
  } catch {
    if (!wrap.isConnected || epoch !== mermaidEpoch) return;
    wrap.classList.add("cm-mermaid-fallback");
    wrap.replaceChildren(buildCodeBlock(info, code));
  }
}

class CodeBlockWidget extends WidgetType {
  constructor(info, code, epoch = 0) {
    super();
    this.info = info;
    this.code = code;
    this.epoch = epoch;
    this.isMermaid = info.trim().toLowerCase() === "mermaid";
  }

  eq(other) {
    return other.info === this.info && other.code === this.code && other.epoch === this.epoch;
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-block-wrap";
    if (!this.isMermaid) {
      const pre = buildCodeBlock(this.info, this.code);
      pre.addEventListener("click", () => revealBlockSource(view, wrap));
      wrap.appendChild(pre);
      return wrap;
    }
    const root = document.createElement("div");
    root.className = "cm-mermaid-block";
    const loading = document.createElement("span");
    loading.className = "cm-mermaid-loading";
    loading.textContent = "Mermaid…";
    root.appendChild(loading);
    root.addEventListener("click", () => revealBlockSource(view, wrap));
    wrap.appendChild(root);
    void renderMermaidInto(root, this.code, this.epoch, this.info);
    return wrap;
  }
}

function directChildren(node) {
  const children = [];
  for (let child = node.firstChild; child; child = child.nextSibling) children.push(child);
  return children;
}

function renderInline(text) {
  const tree = markdownLanguage.parser.parse(text);
  const frag = document.createDocumentFragment();
  const walkInline = (parent, node) => {
    if (node.name === "Document" || node.name === "Paragraph") {
      let pos = node.from;
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.from > pos) parent.appendChild(document.createTextNode(text.slice(pos, child.from)));
        walkInline(parent, child);
        pos = child.to;
      }
      if (node.to > pos) parent.appendChild(document.createTextNode(text.slice(pos, node.to)));
      return;
    }
    if (node.name === "EmphasisMark" || node.name === "StrikethroughMark") return;
    const tag = { StrongEmphasis: "strong", Emphasis: "em", Strikethrough: "del" }[node.name];
    if (tag) {
      const el = document.createElement(tag);
      let pos = node.from;
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.from > pos) el.appendChild(document.createTextNode(text.slice(pos, child.from)));
        walkInline(el, child);
        pos = child.to;
      }
      if (node.to > pos) el.appendChild(document.createTextNode(text.slice(pos, node.to)));
      parent.appendChild(el);
      return;
    }
    if (node.name === "InlineCode") {
      const code = document.createElement("code");
      const marks = directChildren(node).filter((c) => c.name === "CodeMark");
      code.textContent =
        marks.length >= 2
          ? text.slice(marks[0].to, marks[marks.length - 1].from)
          : text.slice(node.from, node.to).replace(/^`+|`+$/g, "");
      parent.appendChild(code);
      return;
    }
    if (node.name === "Link") {
      const marks = directChildren(node).filter((c) => c.name === "LinkMark");
      const label = marks.length >= 2 ? text.slice(marks[0].to, marks[1].from) : "";
      if (label) {
        const span = document.createElement("span");
        span.className = "cm-link";
        span.textContent = label;
        parent.appendChild(span);
      } else {
        parent.appendChild(document.createTextNode(text.slice(node.from, node.to)));
      }
      return;
    }
    if (node.name === "Image") {
      const children = directChildren(node);
      const marks = children.filter((c) => c.name === "LinkMark");
      const url = children.find((c) => c.name === "URL");
      const img = document.createElement("img");
      img.className = "cm-image";
      img.alt = marks.length >= 2 ? text.slice(marks[0].to, marks[1].from) : "";
      if (url) img.src = text.slice(url.from, url.to);
      img.loading = "lazy";
      parent.appendChild(img);
      return;
    }
    if (node.name === "Autolink") {
      const url = directChildren(node).find((c) => c.name === "URL");
      const span = document.createElement("span");
      span.className = "cm-link";
      span.textContent = url
        ? text.slice(url.from, url.to)
        : text.slice(node.from, node.to).replace(/^<|>$/g, "");
      parent.appendChild(span);
      return;
    }
    if (node.name === "URL") {
      const span = document.createElement("span");
      span.className = "cm-link";
      span.textContent = text.slice(node.from, node.to);
      parent.appendChild(span);
      return;
    }
    parent.appendChild(document.createTextNode(text.slice(node.from, node.to)));
  };
  walkInline(frag, tree.topNode);
  return frag;
}

function tableRowCells(doc, row, columns) {
  const cells = new Array(columns).fill("");
  const first = row.firstChild;
  const leadingPipe = Boolean(first && first.name === "TableDelimiter" && first.from === row.from);
  let delimiters = 0;
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.name === "TableDelimiter") delimiters++;
    else if (child.name === "TableCell") {
      const col = delimiters - (leadingPipe ? 1 : 0);
      if (col >= 0 && col < columns) cells[col] = doc.sliceString(child.from, child.to);
    }
  }
  return cells;
}

function tableData(doc, node) {
  let header = null;
  const body = [];
  for (const child of directChildren(node)) {
    if (child.name === "TableHeader") header = child;
    else if (child.name === "TableRow") body.push(child);
  }
  if (!header) return null;
  const parts = doc.sliceString(header.from, header.to).split("|").map((s) => s.trim());
  if (parts[0] === "") parts.shift();
  if (parts.length && parts[parts.length - 1] === "") parts.pop();
  const columns = parts.length;
  if (!columns) return null;
  const rows = [tableRowCells(doc, header, columns), ...body.map((row) => tableRowCells(doc, row, columns))];
  const second = doc.line(doc.lineAt(node.from).number + 1).text.replace(/^(\s*>\s*)+/, "");
  const delimiters = second.split("|").map((s) => s.trim());
  if (delimiters[0] === "") delimiters.shift();
  if (delimiters.length && delimiters[delimiters.length - 1] === "") delimiters.pop();
  const alignments = [];
  for (let i = 0; i < columns; i++) {
    const cell = delimiters[i] ?? "";
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    alignments.push(left && right ? "center" : right ? "right" : left ? "left" : null);
  }
  return { rows, alignments };
}

class TableWidget extends WidgetType {
  constructor(rows, alignments) {
    super();
    this.rows = rows;
    this.alignments = alignments;
  }

  eq(other) {
    return (
      other instanceof TableWidget &&
      JSON.stringify(other.rows) === JSON.stringify(this.rows) &&
      JSON.stringify(other.alignments) === JSON.stringify(this.alignments)
    );
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-table-wrap";
    const table = document.createElement("table");
    table.className = "cm-table";
    const makeCell = (tag, text, index) => {
      const cell = document.createElement(tag);
      const align = this.alignments[index];
      if (align) cell.style.textAlign = align;
      cell.appendChild(renderInline(text));
      return cell;
    };
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    (this.rows[0] || []).forEach((text, i) => headRow.appendChild(makeCell("th", text, i)));
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (let r = 1; r < this.rows.length; r++) {
      const tr = document.createElement("tr");
      this.rows[r].forEach((text, i) => tr.appendChild(makeCell("td", text, i)));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    wrap.addEventListener("click", () => {
      const pos = view.posAtDOM(wrap);
      if (pos != null) {
        view.dispatch({ selection: { anchor: pos + 1 }, scrollIntoView: true });
        view.focus();
      }
    });
    return wrap;
  }
}

function collectHiddenBlocks(state) {
  const doc = state.doc;
  const hidden = [];
  const focused = state.field(editorFocused, false) ?? true;
  const cursor = getTree(state).cursor();
  const visit = () => {
    const node = cursor.node;
    if (node.name === "Table") {
      const from = doc.lineAt(node.from).from;
      const to = doc.lineAt(node.to).to;
      if (!selectionTouches(state, from, to, focused)) {
        const data = tableData(doc, node);
        if (data) {
          hidden.push({
            from,
            to,
            deco: Decoration.replace({
              widget: new TableWidget(data.rows, data.alignments),
              block: true,
            }).range(from, to),
          });
        }
      }
      return;
    }
    if (node.name === "FencedCode") {
      const from = doc.lineAt(node.from).from;
      const to = doc.lineAt(node.to).to;
      if (!selectionTouches(state, from, to, focused)) {
        let info = "";
        let code = "";
        for (let child = node.firstChild; child; child = child.nextSibling) {
          if (child.name === "CodeInfo") info = doc.sliceString(child.from, child.to).trim();
          else if (child.name === "CodeText") code += doc.sliceString(child.from, child.to);
        }
        hidden.push({
          from,
          to,
          deco: Decoration.replace({
            widget: new CodeBlockWidget(
              info,
              code,
              info.trim().toLowerCase() === "mermaid" ? mermaidEpoch : 0,
            ),
            block: true,
          }).range(from, to),
        });
      }
      return;
    }
    if (cursor.firstChild()) {
      do {
        visit();
      } while (cursor.nextSibling());
      cursor.parent();
    }
  };
  visit();
  return hidden;
}

function buildDecorations(state) {
  const ranges = [];
  const doc = state.doc;
  const focused = state.field(editorFocused, false) ?? true;
  const touches = (from, to) => selectionTouches(state, from, to, focused);
  const hiddenBlocks = collectHiddenBlocks(state);
  const intersectsHidden = (from, to) => hiddenBlocks.some((h) => from < h.to && to > h.from);
  const lineHidden = (pos) => hiddenBlocks.some((h) => pos >= h.from && pos <= h.to);
  const quoteDepths = new Map();
  const alerts = findAlerts(state);
  const alertByBlockFrom = new Map(alerts.map((alert) => [alert.blockFrom, alert]));
  const alertByHeaderFrom = new Map(alerts.map((alert) => [alert.firstLineFrom, alert]));
  const alertMarkers = alerts.map((alert) => ({ from: alert.markerFrom, to: alert.markerTo }));
  const alertLines = new Map();
  for (const alert of alerts) {
    const first = doc.lineAt(alert.blockFrom).number;
    const last = doc.lineAt(Math.max(alert.blockFrom, alert.blockTo - 1)).number;
    for (let n = first; n <= last; n++) {
      alertLines.set(doc.line(n).from, {
        typeUpper: alert.typeUpper,
        typeLower: alert.typeLower,
        header: n === first,
        end: n === last,
      });
    }
  }

  const mark = (from, to, cls) => {
    if (from < to && !intersectsHidden(from, to)) ranges.push(Decoration.mark({ class: cls }).range(from, to));
  };
  const hide = (from, to) => {
    if (from < to && !intersectsHidden(from, to)) ranges.push(Decoration.replace({}).range(from, to));
  };
  const childrenOf = (node) => {
    const children = [];
    for (let child = node.firstChild; child; child = child.nextSibling) children.push(child);
    return children;
  };

  const decorateHeading = (node, level) => {
    const line = doc.lineAt(node.from);
    if (!lineHidden(line.from)) {
      ranges.push(Decoration.line({ class: `cm-heading cm-h${level}` }).range(line.from));
    }
    if (touches(node.from, node.to)) return false;
    for (const child of childrenOf(node)) {
      if (child.name !== "HeaderMark") continue;
      const end = doc.sliceString(child.to, child.to + 1) === " " ? child.to + 1 : child.to;
      hide(child.from, end);
    }
  };

  const decorateDelimited = (node, cls, markName) => {
    if (touches(node.from, node.to)) {
      mark(node.from, node.to, cls);
      return false;
    }
    const marks = childrenOf(node).filter((child) => child.name === markName);
    if (marks.length < 2) return false;
    for (const m of marks) hide(m.from, m.to);
    const from = marks[0].to;
    const to = marks[marks.length - 1].from;
    mark(from, to, cls);
    return (child) => child.from >= from && child.to <= to;
  };

  const decorateInlineCode = (node) => {
    if (touches(node.from, node.to)) {
      mark(node.from, node.to, "cm-inline-code");
      return false;
    }
    const marks = childrenOf(node).filter((child) => child.name === "CodeMark");
    if (marks.length < 2) return false;
    for (const m of marks) hide(m.from, m.to);
    mark(marks[0].to, marks[marks.length - 1].from, "cm-inline-code");
    return false;
  };

  const decorateLink = (node) => {
    if (alertMarkers.some((m) => node.from >= m.from && node.to <= m.to)) return false;
    if (touches(node.from, node.to)) {
      mark(node.from, node.to, "cm-link");
      return false;
    }
    const children = childrenOf(node);
    const linkMarks = children.filter((child) => child.name === "LinkMark");
    if (linkMarks.length < 2) return false;
    const labelFrom = linkMarks[0].to;
    const labelTo = linkMarks[1].from;
    const label = doc.sliceString(labelFrom, labelTo);
    const hasTarget =
      linkMarks.length >= 3 || children.some((child) => child.name === "URL" || child.name === "LinkLabel");
    if (!label || !hasTarget) return false;
    hide(node.from, labelFrom);
    hide(labelTo, node.to);
    mark(labelFrom, labelTo, "cm-link");
    return (child) => child.from >= labelFrom && child.to <= labelTo;
  };

  const decorateImage = (node) => {
    if (touches(node.from, node.to)) return false;
    if (intersectsHidden(node.from, node.to)) return false;
    const children = childrenOf(node);
    const url = children.find((child) => child.name === "URL");
    if (!url) return false;
    const linkMarks = children.filter((child) => child.name === "LinkMark");
    const src = doc.sliceString(url.from, url.to);
    const alt = linkMarks.length >= 2 ? doc.sliceString(linkMarks[0].to, linkMarks[1].from) : "";
    ranges.push(Decoration.replace({ widget: new ImageWidget(src, alt) }).range(node.from, node.to));
    return false;
  };

  const decorateAutolink = (node) => {
    if (touches(node.from, node.to)) return false;
    const children = childrenOf(node);
    const url = children.find((child) => child.name === "URL");
    const marks = children.filter((child) => child.name === "LinkMark");
    if (!url || marks.length < 2) return false;
    hide(marks[0].from, marks[0].to);
    hide(marks[marks.length - 1].from, marks[marks.length - 1].to);
    mark(url.from, url.to, "cm-link");
    return false;
  };

  const decorateBareUrl = (node) => {
    if (node.parent && node.parent.name === "Paragraph") mark(node.from, node.to, "cm-link");
    return false;
  };

  const decorateBlockquote = (node) => {
    let depth = 0;
    for (let n = node; n; n = n.parent) {
      if (n.name === "Blockquote") depth++;
    }
    depth = Math.min(depth, 3);
    const first = doc.lineAt(node.from).number;
    const last = doc.lineAt(Math.max(node.from, node.to - 1)).number;
    for (let n = first; n <= last; n++) {
      const pos = doc.line(n).from;
      if (lineHidden(pos)) continue;
      quoteDepths.set(pos, Math.max(quoteDepths.get(pos) ?? 0, depth));
    }
    const alert = alertByBlockFrom.get(node.from);
    if (
      alert &&
      !touches(alert.firstLineFrom, alert.firstLineTo) &&
      !intersectsHidden(alert.markerFrom, alert.markerTo)
    ) {
      ranges.push(
        Decoration.replace({ widget: new AlertTitleWidget(alert.typeUpper, alert.label) }).range(
          alert.markerFrom,
          alert.markerTo,
        ),
      );
    }
  };

  const decorateQuoteMark = (node) => {
    if (intersectsHidden(node.from, node.to)) return false;
    const headerAlert = alertByHeaderFrom.get(doc.lineAt(node.from).from);
    if (headerAlert && touches(headerAlert.firstLineFrom, headerAlert.firstLineTo)) return false;
    if (touches(node.from, node.to)) return false;
    const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
    hide(node.from, end);
    return false;
  };

  const decorateListMark = (node) => {
    if (intersectsHidden(node.from, node.to)) return false;
    const item = node.parent;
    if (!item || item.name !== "ListItem") return false;
    const task = childrenOf(item).find((child) => child.name === "Task");
    if (task) {
      const marker = childrenOf(task).find((child) => child.name === "TaskMarker");
      if (!marker) return false;
      if (touches(node.from, node.to)) return false;
      if (touches(marker.from, marker.to)) return false;
      const end = doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
      hide(node.from, end);
      return false;
    }
    if (!item.parent || item.parent.name !== "BulletList") return false;
    if (touches(node.from, node.to)) return false;
    ranges.push(Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to));
    return false;
  };

  const decorateTaskMarker = (node) => {
    if (intersectsHidden(node.from, node.to)) return false;
    if (touches(node.from, node.to)) return false;
    const ch = doc.sliceString(node.from + 1, node.from + 2);
    const checked = ch === "x" || ch === "X";
    ranges.push(
      Decoration.replace({ widget: new TaskCheckboxWidget(checked, node.from) }).range(node.from, node.to),
    );
    return false;
  };

  const decorateHorizontalRule = (node) => {
    if (intersectsHidden(node.from, node.to)) return false;
    if (touches(node.from, node.to)) return false;
    ranges.push(Decoration.replace({ widget: new HrWidget() }).range(node.from, node.to));
    return false;
  };

  const handlers = {
    ATXHeading1: (node) => decorateHeading(node, 1),
    ATXHeading2: (node) => decorateHeading(node, 2),
    ATXHeading3: (node) => decorateHeading(node, 3),
    ATXHeading4: (node) => decorateHeading(node, 4),
    ATXHeading5: (node) => decorateHeading(node, 5),
    ATXHeading6: (node) => decorateHeading(node, 6),
    Emphasis: (node) => decorateDelimited(node, "cm-em", "EmphasisMark"),
    StrongEmphasis: (node) => decorateDelimited(node, "cm-strong", "EmphasisMark"),
    Strikethrough: (node) => decorateDelimited(node, "cm-strike", "StrikethroughMark"),
    InlineCode: decorateInlineCode,
    Link: decorateLink,
    Image: decorateImage,
    Autolink: decorateAutolink,
    URL: decorateBareUrl,
    SetextHeading1: () => false,
    SetextHeading2: () => false,
    HTMLBlock: () => false,
    HTMLTag: () => false,
    Table: () => false,
    FencedCode: () => false,
    HorizontalRule: decorateHorizontalRule,
    Blockquote: decorateBlockquote,
    QuoteMark: decorateQuoteMark,
    ListMark: decorateListMark,
    TaskMarker: decorateTaskMarker,
  };

  const walk = (cursor) => {
    const node = cursor.node;
    const handler = handlers[node.name];
    const filter = handler ? handler(node) : undefined;
    if (filter === false) return;
    if (!cursor.firstChild()) return;
    do {
      if (!filter || filter(cursor.node)) walk(cursor);
    } while (cursor.nextSibling());
    cursor.parent();
  };

  walk(getTree(state).cursor());
  for (const [pos, depth] of quoteDepths) {
    if (!lineHidden(pos)) {
      const alert = alertLines.get(pos);
      const cls = alert
        ? `cm-blockquote cm-blockquote-${depth} cm-alert cm-alert-${alert.typeLower}${alert.header ? " cm-alert-header" : ""}${alert.end ? " cm-alert-end" : ""}`
        : `cm-blockquote cm-blockquote-${depth}`;
      ranges.push(Decoration.line({ class: cls }).range(pos));
    }
  }
  for (const block of hiddenBlocks) ranges.push(block.deco);
  return Decoration.set(ranges, true);
}

const livePreview = StateField.define({
  create: (state) => buildDecorations(state),
  update: (decorations, tr) => {
    const forced = tr.effects.some((effect) => effect.is(refreshPreview));
    // Keep layout stable while the pointer places the caret; keyboard/edit refreshes it.
    const frozen =
      tr.effects.some((effect) => effect.is(freezePreviewRefresh)) ||
      (tr.selection !== null && tr.isUserEvent("select.pointer"));
    if (!tr.docChanged && !forced && frozen) return decorations;
    return tr.docChanged ||
      tr.selection ||
      forced ||
      tr.startState.field(editorFocused, false) !== tr.state.field(editorFocused, false)
      ? buildDecorations(tr.state)
      : decorations;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const topbar = document.getElementById("topbar");
const outlineNav = document.getElementById("outline");
const outlineToggle = document.getElementById("outline-toggle");
const docCount = document.getElementById("doc-count");
const copyButtonEl = document.getElementById("copy");
const shareButtonEl = document.getElementById("share");
const shareTooltip = document.getElementById("share-tooltip");
const SHARE_FEEDBACK_MS = 2000;
let shareFeedbackTimer = null;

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
let docCountWidth = 0;
let copyWidth = 0;
let shareButtonWidth = 28;
let outlineToggleWidth = 28;
let tasksToggleWidth = 28;
const tasksNav = document.getElementById("tasks");
const tasksToggle = document.getElementById("tasks-toggle");
const outlineResize = document.getElementById("outline-resize");
const tasksResize = document.getElementById("tasks-resize");
const MIN_W = 260;
const MAX_W = 520;
const EDITOR_MIN = 240;
const SMALL_MAX = 768;
const COLUMN_MAX = 820;
let outlineWidth = 260;
let tasksWidth = 260;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function maxWidthFor(side) {
  const vw = window.innerWidth;
  if (vw <= SMALL_MAX) return Math.max(MIN_W, Math.min(MAX_W, vw - 48));
  const otherOpen =
    side === "outline" ? tasksNav.classList.contains("open") : outlineNav.classList.contains("open");
  return Math.min(MAX_W, Math.max(MIN_W, vw - (otherOpen ? MIN_W : 0) - EDITOR_MIN));
}

function applyLayout(priority = null) {
  outlineWidth = clamp(Math.round(outlineWidth), MIN_W, MAX_W);
  tasksWidth = clamp(Math.round(tasksWidth), MIN_W, MAX_W);
  const vw = window.innerWidth;
  const outlineOpen = outlineNav.classList.contains("open");
  const tasksOpen = tasksNav.classList.contains("open");
  const body = document.body;
  if (vw <= SMALL_MAX) {
    body.dataset.layout = "overlay";
  } else {
    if (outlineOpen && tasksOpen && outlineWidth + tasksWidth > vw - EDITOR_MIN) {
      let excess = outlineWidth + tasksWidth - (vw - EDITOR_MIN);
      const order = priority === "outline" ? ["tasks", "outline"] : ["outline", "tasks"];
      for (const side of order) {
        if (excess <= 0) break;
        if (side === "outline") {
          const cut = Math.min(outlineWidth - MIN_W, excess);
          outlineWidth -= cut;
          excess -= cut;
        } else {
          const cut = Math.min(tasksWidth - MIN_W, excess);
          tasksWidth -= cut;
          excess -= cut;
        }
      }
    }
    const openWidths = [outlineOpen ? outlineWidth : null, tasksOpen ? tasksWidth : null].filter(
      (value) => value !== null,
    );
    const centered = openWidths.length === 0 || (vw - COLUMN_MAX) / 2 >= Math.max(...openWidths);
    body.dataset.layout = centered ? "gutter" : "push";
  }
  document.documentElement.style.setProperty("--outline-w", outlineWidth + "px");
  document.documentElement.style.setProperty("--tasks-w", tasksWidth + "px");
  outlineResize.setAttribute("aria-valuenow", String(outlineWidth));
  tasksResize.setAttribute("aria-valuenow", String(tasksWidth));
  fitHeader();
}

function measureHeaderParts() {
  if (getComputedStyle(copyButtonEl).display !== "none" && copyButtonEl.textContent === "Copiar markdown") {
    copyWidth = copyButtonEl.getBoundingClientRect().width;
  }
  if (getComputedStyle(outlineToggle).display !== "none") {
    outlineToggleWidth = outlineToggle.getBoundingClientRect().width;
  }
  if (getComputedStyle(tasksToggle).display !== "none") {
    tasksToggleWidth = tasksToggle.getBoundingClientRect().width;
  }
  if (getComputedStyle(shareButtonEl).display !== "none") {
    shareButtonWidth = shareButtonEl.getBoundingClientRect().width;
  }
}

function measureDocCount() {
  docCount.style.display = "flex";
  docCountWidth = docCount.getBoundingClientRect().width;
}

function fitHeader() {
  const vw = window.innerWidth;
  const outlineOpen = outlineNav.classList.contains("open");
  const tasksOpen = tasksNav.classList.contains("open");
  const headerWidth = Math.max(
    0,
    vw -
      (outlineOpen ? Math.min(outlineWidth, vw - 48) : 0) -
      (tasksOpen ? Math.min(tasksWidth, vw - 48) : 0),
  );
  const compact = headerWidth < 300;
  topbar.classList.toggle("compact", compact);
  let onlyOutline = false;
  let onlyTasks = false;
  if (headerWidth === 0) {
    onlyOutline = true;
    onlyTasks = true;
  } else if (headerWidth < 68) {
    if (outlineOpen && !tasksOpen) onlyOutline = true;
    else onlyTasks = true;
  }
  topbar.classList.toggle("only-outline-toggle", onlyOutline);
  topbar.classList.toggle("only-tasks-toggle", onlyTasks);
  const shareMinWidth = compact ? 8 + 4 + outlineToggleWidth + shareButtonWidth + 8 + tasksToggleWidth : 0;
  const showShare = !compact || headerWidth >= shareMinWidth;
  shareButtonEl.style.display = showShare ? "" : "none";
  const minWidth = 52 + 160 + 8 + docCountWidth + 8 + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth + 16;
  const showDocCount = !compact && vw >= minWidth && headerWidth >= minWidth;
  docCount.style.display = showDocCount ? "flex" : "none";
  const copyMinWidth = compact
    ? 8 + 4 + outlineToggleWidth + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth
    : outlineToggleWidth + 28 + 12 + 12 + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth;
  copyButtonEl.style.display = showShare && headerWidth >= copyMinWidth ? "" : "none";
}

function attachResize(handle, side) {
  let pointerId = null;
  let startX = 0;
  let startW = 0;
  const widthOf = () => (side === "outline" ? outlineWidth : tasksWidth);
  const setWidth = (value) => {
    if (side === "outline") outlineWidth = value;
    else tasksWidth = value;
  };

  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointerId !== null) return;
    event.preventDefault();
    pointerId = event.pointerId;
    startX = event.clientX;
    const vw = window.innerWidth;
    const current = widthOf();
    startW =
      vw <= SMALL_MAX
        ? Math.min(current, Math.max(MIN_W, Math.min(MAX_W, vw - 48)))
        : current;
    try {
      handle.setPointerCapture(pointerId);
    } catch {}
    document.body.classList.add("resizing");
    handle.classList.add("active");
  });

  handle.addEventListener("pointermove", (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const delta = side === "outline" ? event.clientX - startX : startX - event.clientX;
    setWidth(clamp(Math.round(startW + delta), MIN_W, maxWidthFor(side)));
    applyLayout(side);
  });

  const finish = (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    try {
      handle.releasePointerCapture(pointerId);
    } catch {}
    pointerId = null;
    document.body.classList.remove("resizing");
    handle.classList.remove("active");
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
  handle.addEventListener("lostpointercapture", finish);

  handle.addEventListener("dblclick", () => {
    setWidth(MIN_W);
    applyLayout(side);
  });

  handle.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let delta = 0;
    if (side === "outline") {
      if (event.key === "ArrowRight") delta = 16;
      else if (event.key === "ArrowLeft") delta = -16;
    } else if (event.key === "ArrowLeft") delta = 16;
    else if (event.key === "ArrowRight") delta = -16;
    if (!delta) return;
    event.preventDefault();
    const next = clamp(widthOf() + delta, MIN_W, maxWidthFor(side));
    if (next !== widthOf()) {
      setWidth(next);
      applyLayout(side);
    }
  });
}

attachResize(outlineResize, "outline");
attachResize(tasksResize, "tasks");
window.addEventListener("resize", () => applyLayout());
const OUTLINE_SKIP = new Set(["EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "LinkTitle", "LinkLabel", "URL", "TaskMarker"]);

function headingLabel(node, doc) {
  let text = "";
  const collect = (parent) => {
    let pos = parent.from;
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.from > pos) text += doc.sliceString(pos, child.from);
      const keepUrl = child.name === "URL" && child.parent?.name === "Autolink";
      if (child.name === "HeaderMark" || (OUTLINE_SKIP.has(child.name) && !keepUrl)) {
        // Skip delimiter/target nodes and their ranges.
      } else if (!child.firstChild || keepUrl) {
        text += doc.sliceString(child.from, child.to);
      } else {
        collect(child);
      }
      pos = child.to;
    }
    if (parent.to > pos) text += doc.sliceString(pos, parent.to);
  };
  collect(node);
  return text.replace(/\s+/g, " ").trim();
}

function outlineHeadings(state) {
  const tree = ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
  const headings = [];
  tree.iterate({
    enter: (node) => {
      const match = /^ATXHeading([1-6])$/.exec(node.name);
      if (!match) return;
      const text = headingLabel(node.node, state.doc);
      if (text) headings.push({ level: Number(match[1]), text, pos: node.from });
    },
  });
  return headings;
}

function renderOutline() {
  const headings = outlineHeadings(view.state);
  outlineNav.replaceChildren();
  if (headings.length === 0) {
    const empty = document.createElement("p");
    empty.className = "outline-empty";
    empty.textContent = "Sem títulos";
    outlineNav.appendChild(empty);
    return;
  }
  const root = document.createElement("ul");
  root.className = "outline-tree";
  const stack = [{ level: 0, list: root }];
  for (const heading of headings) {
    while (stack.length > 1 && stack[stack.length - 1].level >= heading.level) stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent.list) {
      parent.list = document.createElement("ul");
      parent.list.className = "outline-tree";
      parent.li.appendChild(parent.list);
    }
    const li = document.createElement("li");
    const item = document.createElement("button");
    item.type = "button";
    item.className = "outline-item";
    item.dataset.pos = String(heading.pos);
    item.textContent = heading.text;
    li.appendChild(item);
    parent.list.appendChild(li);
    stack.push({ level: heading.level, li, list: null });
  }
  outlineNav.appendChild(root);
}

function tasksFor(state) {
  const tree = ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
  const found = [];
  tree.iterate({
    enter: (node) => {
      if (node.name !== "TaskMarker") return;
      let task = node.node.parent;
      while (task && task.name !== "Task") task = task.parent;
      if (!task) return;
      const pos = node.from;
      const marker = state.doc.sliceString(pos, pos + 3);
      if (marker[0] !== "[" || marker[2] !== "]" || (marker[1] !== " " && marker[1] !== "x" && marker[1] !== "X")) return;
      const text = headingLabel(task, state.doc);
      if (!text) return;
      found.push({ pos, checked: marker[1] === "x" || marker[1] === "X", text });
    },
  });
  return found;
}

function pruneTaskEntries(entries) {
  const kept = [];
  for (const entry of entries) {
    if (entry.type === "task") {
      kept.push(entry);
      continue;
    }
    const children = pruneTaskEntries(entry.items);
    if (children.length > 0) kept.push({ type: "section", heading: entry.heading, items: children });
  }
  return kept;
}

function buildTaskList(entries) {
  const list = document.createElement("ul");
  list.className = "outline-tree";
  for (const entry of entries) {
    const li = document.createElement("li");
    if (entry.type === "task") {
      li.className = "tasks-task";
      const row = document.createElement("div");
      row.className = "tasks-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "tasks-checkbox";
      checkbox.dataset.pos = String(entry.task.pos);
      checkbox.checked = entry.task.checked;
      checkbox.setAttribute("aria-label", "Marcar tarefa");
      const item = document.createElement("button");
      item.type = "button";
      item.className = "outline-item tasks-item";
      item.dataset.pos = String(entry.task.pos);
      item.textContent = entry.task.text;
      row.append(checkbox, item);
      li.appendChild(row);
    } else {
      li.className = "tasks-section";
      const heading = document.createElement("button");
      heading.type = "button";
      heading.className = "outline-item tasks-heading";
      heading.dataset.pos = String(entry.heading.pos);
      heading.textContent = entry.heading.text;
      li.appendChild(heading);
      li.appendChild(buildTaskList(entry.items));
    }
    list.appendChild(li);
  }
  return list;
}

function renderTasks() {
  const focused = document.activeElement;
  const focusedPos =
    focused instanceof Element && focused.classList.contains("tasks-checkbox") && tasksNav.contains(focused)
      ? focused.dataset.pos
      : null;
  tasksNav.replaceChildren();
  const tasks = tasksFor(view.state);
  if (tasks.length === 0) {
    const empty = document.createElement("p");
    empty.className = "outline-empty";
    empty.textContent = "Sem tarefas";
    tasksNav.appendChild(empty);
    return;
  }
  const headings = outlineHeadings(view.state);
  const rootItems = [];
  const stack = [];
  let hi = 0;
  let ti = 0;
  while (hi < headings.length || ti < tasks.length) {
    const heading = hi < headings.length ? headings[hi] : null;
    const task = ti < tasks.length ? tasks[ti] : null;
    if (heading && (!task || heading.pos < task.pos)) {
      hi++;
      while (stack.length > 0 && stack[stack.length - 1].level >= heading.level) stack.pop();
      const parentItems = stack.length > 0 ? stack[stack.length - 1].items : rootItems;
      const section = { type: "section", heading, items: [] };
      parentItems.push(section);
      stack.push({ level: heading.level, items: section.items });
    } else {
      ti++;
      const parentItems = stack.length > 0 ? stack[stack.length - 1].items : rootItems;
      parentItems.push({ type: "task", task });
    }
  }
  tasksNav.appendChild(buildTaskList(pruneTaskEntries(rootItems)));
  if (focusedPos !== null) {
    const next = [...tasksNav.querySelectorAll(".tasks-checkbox")].find((input) => input.dataset.pos === focusedPos);
    if (next) next.focus({ preventScroll: true });
  }
}

function updateDocCount() {
  const doc = view.state.doc;
  const text = doc.toString();
  const lineCount = text.length === 0 ? 0 : doc.lines;
  const charCount = [...text].length;
  docCount.textContent = `${lineCount} ${lineCount === 1 ? "linha" : "linhas"} · ${charCount} ${charCount === 1 ? "caractere" : "caracteres"}`;
  measureHeaderParts();
  measureDocCount();
  fitHeader();
}

function focusHeaderToggle(preferred) {
  const fallback = preferred === outlineToggle ? tasksToggle : outlineToggle;
  const visible = (el) => getComputedStyle(el).display !== "none";
  if (visible(preferred)) preferred.focus();
  else if (visible(fallback)) fallback.focus();
}

function setOutlineOpen(open) {
  const restoreFocus = !open && outlineNav.contains(document.activeElement);
  outlineNav.classList.toggle("open", open);
  document.body.classList.toggle("outline-open", open);
  outlineNav.setAttribute("aria-hidden", String(!open));
  outlineNav.toggleAttribute("inert", !open);
  outlineToggle.setAttribute("aria-expanded", String(open));
  outlineResize.hidden = !open;
  outlineResize.tabIndex = open ? 0 : -1;
  applyLayout();
  if (restoreFocus) focusHeaderToggle(outlineToggle);
}

function setTasksOpen(open) {
  const restoreFocus = !open && tasksNav.contains(document.activeElement);
  tasksNav.classList.toggle("open", open);
  document.body.classList.toggle("tasks-open", open);
  tasksNav.toggleAttribute("inert", !open);
  tasksNav.setAttribute("aria-hidden", String(!open));
  tasksToggle.setAttribute("aria-expanded", String(open));
  tasksResize.hidden = !open;
  tasksResize.tabIndex = open ? 0 : -1;
  applyLayout();
  if (restoreFocus) focusHeaderToggle(tasksToggle);
}

tasksToggle.addEventListener("click", () => {
  setTasksOpen(!tasksNav.classList.contains("open"));
});

tasksNav.addEventListener("change", (event) => {
  if (!(event.target instanceof HTMLInputElement) || !event.target.classList.contains("tasks-checkbox")) return;
  const pos = Number(event.target.dataset.pos);
  if (!Number.isInteger(pos) || pos < 0 || pos > view.state.doc.length - 3) {
    renderTasks();
    return;
  }
  const current = view.state.doc.sliceString(pos, pos + 3);
  if (current !== "[ ]" && current !== "[x]" && current !== "[X]") {
    renderTasks();
    return;
  }
  view.dispatch({ changes: { from: pos, to: pos + 3, insert: current === "[ ]" ? "[x]" : "[ ]" } });
});

tasksNav.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("button.tasks-item, button.tasks-heading");
  if (!button || !tasksNav.contains(button)) return;
  const pos = Number(button.dataset.pos);
  if (!Number.isFinite(pos) || pos < 0 || pos > view.state.doc.length) return;
  const line = view.state.doc.lineAt(Math.trunc(pos));
  view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) });
});

outlineToggle.addEventListener("click", () => {
  setOutlineOpen(!outlineNav.classList.contains("open"));
});

outlineNav.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const item = event.target.closest(".outline-item");
  if (!item || !outlineNav.contains(item)) return;
  const pos = Number(item.dataset.pos);
  if (!Number.isFinite(pos) || pos < 0 || pos > view.state.doc.length) return;
  const line = view.state.doc.lineAt(Math.trunc(pos));
  view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) });
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || unsavedDialog.open || notFoundDialog.open || invalidShareDialog.open || shareLimitDialog.open) return;
  const tasksOpen = tasksNav.classList.contains("open");
  const outlineOpen = outlineNav.classList.contains("open");
  if (!tasksOpen && !outlineOpen) return;
  const active = document.activeElement;
  if (tasksOpen && active && tasksNav.contains(active)) {
    setTasksOpen(false);
  } else if (outlineOpen && active && outlineNav.contains(active)) {
    setOutlineOpen(false);
  } else {
    if (outlineOpen) setOutlineOpen(false);
    if (tasksOpen) setTasksOpen(false);
  }
});

const editorExtensions = [
  history(),
  keymap.of([...defaultKeymap, ...historyKeymap]),
  markdown({ base: markdownLanguage, addKeymap: false, pasteURLAsLink: false }),
  editorFocused,
  EditorView.domEventHandlers({
    focus: (_event, view) => {
      if (!view.state.field(editorFocused)) {
        view.dispatch({
          effects: pointerDown
            ? [setEditorFocused.of(true), freezePreviewRefresh.of(null)]
            : setEditorFocused.of(true),
        });
      }
    },
    blur: (_event, view) => {
      if (view.state.field(editorFocused)) view.dispatch({ effects: setEditorFocused.of(false) });
    },
  }),
  livePreview,
  EditorView.lineWrapping,
  EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      renderOutline();
      renderTasks();
      updateDocCount();
      if (!openingFile) {
        if (fileHandle) scheduleSave();
        else if (isSharedRoute(currentRoute)) showSharedStatus();
      }
    }
  }),
];

const view = new EditorView({
  doc: "",
  parent: document.getElementById("editor"),
  extensions: editorExtensions,
});
view.focus();
const darkSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
darkSchemeQuery.addEventListener("change", () => {
  mermaidEpoch++;
  view.dispatch({ effects: refreshPreview.of(null) });
});
renderOutline();
renderTasks();
updateDocCount();
applyLayout();

const button = document.getElementById("copy");
let copying = false;

button.addEventListener("click", async () => {
  if (copying) return;
  copying = true;
  try {
    await navigator.clipboard.writeText(view.state.doc.toString());
    button.textContent = "Copiado";
  } catch {
    button.textContent = "Não foi possível copiar";
  }
  setTimeout(() => {
    button.textContent = "Copiar markdown";
    copying = false;
  }, 1500);
});

let sharing = false;

shareButtonEl.addEventListener("click", async () => {
  if (sharing) return;
  clearShareFeedback();
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    showWarning("Compartilhar link requer abrir o editor por HTTP(S)");
    return;
  }
  sharing = true;
  try {
    const url = appRouteUrl(sharedRouteForText(view.state.doc.toString()));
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
    showWarning(url.length > SHARE_WARN_URL_LENGTH ? "Link copiado · pode falhar em alguns apps" : "Link copiado");
    showShareFeedback();
  } finally {
    sharing = false;
  }
});

const statusEl = document.getElementById("status");
const unsavedDialog = document.getElementById("unsaved-dialog");
const notFoundDialog = document.getElementById("not-found-dialog");
const invalidShareDialog = document.getElementById("invalid-share-dialog");
const shareLimitDialog = document.getElementById("share-limit-dialog");
const SHARE_WARN_URL_LENGTH = 2000;
const SHARE_MAX_URL_LENGTH = 32000;
let missingRoute = null;
let navigationToken = 0;
let handledHref = location.href;
let fileHandle = null;
let fileName = "";
let readOnly = false;
let openingFile = false;
let dropBusy = false;
let currentFileStatus = "";
let currentStatusAlert = "";
let warningTimer = null;
let unsavedResolve = null;
let lastSavedText = "";
let lastWriteFailed = false;
let saveTimer = null;
let saveToken = 0;
let saveDirty = false;
let writeLoop = null;

function showStatus(text, alert = "") {
  if (warningTimer !== null) {
    clearTimeout(warningTimer);
    warningTimer = null;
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

function showFileStatus(state) {
  currentFileStatus = `${fileName} · ${state}`;
  currentStatusAlert = "";
  showStatus(currentFileStatus);
}

function showWarning(text) {
  showStatus(text);
  warningTimer = setTimeout(() => {
    warningTimer = null;
    showStatus(currentFileStatus, currentStatusAlert);
  }, 3000);
}

function cancelSaveTimer() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveToken++;
}

function scheduleSave() {
  if (!fileHandle || readOnly) return;
  showFileStatus("Salvando…");
  cancelSaveTimer();
  const token = saveToken;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (token !== saveToken) return;
    saveDirty = true;
    void runWrites();
  }, 500);
}

function runWrites() {
  if (writeLoop) return writeLoop;
  const loop = (async () => {
    while (saveDirty && fileHandle) {
      saveDirty = false;
      const handle = fileHandle;
      const text = view.state.doc.toString();
      let w = null;
      try {
        w = await handle.createWritable();
        await w.write(text);
        await w.close();
      } catch {
        if (w) {
          try {
            await w.abort?.();
          } catch {}
        }
        if (handle !== fileHandle) continue;
        lastWriteFailed = true;
        saveDirty = false;
        showFileStatus("Falha ao salvar");
        break;
      }
      if (handle !== fileHandle) continue;
      lastSavedText = text;
      lastWriteFailed = false;
      if (saveDirty || saveTimer !== null || view.state.doc.toString() !== text) {
        showFileStatus("Salvando…");
      } else {
        showFileStatus("Salvo");
      }
    }
  })();
  writeLoop = loop.finally(() => {
    writeLoop = null;
  });
  return writeLoop;
}

async function flushSave() {
  if (!fileHandle || readOnly) return false;
  if (saveTimer !== null) {
    cancelSaveTimer();
    saveDirty = true;
  }
  const isSaved = () => view.state.doc.toString() === lastSavedText && !lastWriteFailed;
  let retriedAfterFailure = false;
  while (fileHandle && (saveDirty || writeLoop !== null || !isSaved() || saveTimer !== null)) {
    if (writeLoop) {
      await writeLoop;
    } else {
      if (lastWriteFailed && !saveDirty && saveTimer === null) {
        if (retriedAfterFailure || view.state.doc.toString() === lastSavedText) break;
        retriedAfterFailure = true;
        saveDirty = true;
      }
      await runWrites();
    }
    if (saveTimer !== null) {
      cancelSaveTimer();
      saveDirty = true;
    }
  }
  return isSaved();
}

let savingPromise = null;

async function saveNow() {
  if (fileHandle !== null && !readOnly) {
    const nothingPending =
      saveTimer === null &&
      writeLoop === null &&
      !saveDirty &&
      view.state.doc.toString() === lastSavedText &&
      !lastWriteFailed;
    if (nothingPending) {
      showFileStatus("Salvo");
      return;
    }
    if (saveTimer !== null) {
      cancelSaveTimer();
      saveDirty = true;
    }
    showFileStatus("Salvando…");
    if (!savingPromise) {
      savingPromise = flushSave().finally(() => {
        savingPromise = null;
      });
    }
    await savingPromise;
    if (
      view.state.doc.toString() === lastSavedText &&
      writeLoop === null &&
      !saveDirty &&
      saveTimer === null
    ) {
      lastWriteFailed = false;
      showFileStatus("Salvo");
    }
    return;
  }
  downloadCurrent(readOnly && fileName ? fileName : "markdown.md");
  showWarning("Download iniciado");
}

document.addEventListener("keydown", (event) => {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    event.shiftKey ||
    event.key.toLowerCase() !== "s"
  ) {
    return;
  }
  event.preventDefault();
  if (event.repeat || unsavedDialog.open) return;
  void saveNow();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void flushSave();
});
window.addEventListener("pagehide", () => {
  void flushSave();
});

function finishUnsaved(choice) {
  if (!unsavedResolve) return;
  const resolve = unsavedResolve;
  unsavedResolve = null;
  if (unsavedDialog.open) unsavedDialog.close();
  resolve(choice);
}

document.getElementById("unsaved-save").addEventListener("click", () => finishUnsaved("save"));
document.getElementById("unsaved-discard").addEventListener("click", () => finishUnsaved("discard"));
unsavedDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  finishUnsaved("cancel");
});

function askUnsaved() {
  return new Promise((resolve) => {
    unsavedResolve = resolve;
    unsavedDialog.showModal();
  });
}

function downloadCurrent(name) {
  const blob = new Blob([view.state.doc.toString()], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resetToEmptyDocument() {
  closeShareLimit();
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = null;
  fileName = "";
  readOnly = false;
  currentRoute = null;
  lastSavedText = "";
  view.setState(EditorState.create({ doc: "", extensions: editorExtensions }));
  renderOutline();
  renderTasks();
  updateDocCount();
  currentFileStatus = "";
  currentStatusAlert = "";
  if (warningTimer !== null) {
    clearTimeout(warningTimer);
    warningTimer = null;
  }
  statusEl.textContent = "";
}

function loadEditorDocument(text) {
  closeShareLimit();
  const doc = text.replace(/\r\n?/g, "\n");
  openingFile = true;
  try {
    view.setState(EditorState.create({ doc, extensions: editorExtensions }));
  } finally {
    openingFile = false;
  }
  renderOutline();
  renderTasks();
  updateDocCount();
  lastSavedText = doc;
  view.focus();
  return doc;
}

function applyRouteDocument(handle, route, text) {
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = handle;
  fileName = handle.name;
  readOnly = false;
  currentRoute = route;
  loadEditorDocument(text);
  showFileStatus("Salvo");
}

function showSharedStatus() {
  currentFileStatus = "Link compartilhado";
  currentStatusAlert = view.state.doc.toString() !== lastSavedText ? "Edição não foi salva" : "";
  showStatus(currentFileStatus, currentStatusAlert);
}

function applySharedDocument(route, text) {
  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = null;
  fileName = "";
  readOnly = true;
  currentRoute = route;
  loadEditorDocument(text);
  showSharedStatus();
}

function openInvalidShare() {
  if (!invalidShareDialog.open) invalidShareDialog.showModal();
}

function closeInvalidShare() {
  if (invalidShareDialog.open) invalidShareDialog.close();
}

function closeShareLimit() {
  if (shareLimitDialog.open) shareLimitDialog.close();
}

function openSharedRoute(route) {
  const text = decodeSharedRoute(route);
  if (text === null) {
    resetToEmptyDocument();
    openInvalidShare();
    return false;
  }
  closeNotFound();
  closeInvalidShare();
  applySharedDocument(route, text);
  return true;
}

function closeNotFound() {
  missingRoute = null;
  if (notFoundDialog.open) notFoundDialog.close();
}

function openNotFound(route) {
  missingRoute = route;
  if (!notFoundDialog.open) notFoundDialog.showModal();
}

async function openRoute(route, token = navigationToken) {
  const handle = await getHandle(route);
  if (token !== navigationToken) return false;
  if (!handle) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  const read = await readHandleText(handle);
  if (token !== navigationToken) return false;
  if (read.text === null) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  applyRouteDocument(handle, route, read.text);
  return true;
}

notFoundDialog.addEventListener("close", () => {
  missingRoute = null;
});
document.getElementById("not-found-cancel").addEventListener("click", closeNotFound);
document.getElementById("invalid-share-close").addEventListener("click", closeInvalidShare);
document.getElementById("share-limit-cancel").addEventListener("click", () => {
  if (shareLimitDialog.open) shareLimitDialog.close();
});
document.getElementById("share-limit-download").addEventListener("click", () => {
  if (shareLimitDialog.open) shareLimitDialog.close();
  downloadCurrent(fileName || "markdown.md");
  showWarning("Download iniciado");
});
document.getElementById("not-found-locate").addEventListener("click", async () => {
  const route = missingRoute ?? routeFromHash();
  if (!route) {
    closeNotFound();
    return;
  }
  if (typeof window.showOpenFilePicker !== "function") {
    showWarning("Localizar arquivo não é suportado neste navegador");
    return;
  }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }],
    });
  } catch (error) {
    if (error?.name === "AbortError") return;
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  if (!handle || handle.kind !== "file" || !localRouteForName(handle.name)) {
    showWarning("Só arquivos .md ou .markdown");
    return;
  }
  const sameName = localRouteForName(handle.name) === route;
  const bound = await bindHandleToRoute(handle, { preferredRoute: sameName ? route : null });
  if (!bound) {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  closeNotFound();
  const read = await readHandleText(handle);
  if (read.text === null) {
    resetToEmptyDocument();
    openNotFound(bound);
    return;
  }
  applyRouteDocument(handle, bound, read.text);
});

function restoreRouteUrl() {
  if (!currentRoute) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  setHistoryUrl(appRouteUrl(currentRoute));
}

async function handlePopState(token) {
  const route = routeFromHash();
  if (route && route === currentRoute) return;
  if (fileHandle && !readOnly) {
    const ok = await flushSave();
    if (token !== navigationToken) return;
    if (!ok) {
      restoreRouteUrl();
      return;
    }
  }
  closeShareLimit();
  if (!route) {
    resetToEmptyDocument();
    closeNotFound();
    closeInvalidShare();
    return;
  }
  if (isSharedRoute(route)) {
    closeNotFound();
    closeInvalidShare();
    openSharedRoute(route);
    return;
  }
  closeInvalidShare();
  closeNotFound();
  await openRoute(route, token);
}

function onLocationChange() {
  if (location.href === handledHref) return;
  handledHref = location.href;
  const token = ++navigationToken;
  void handlePopState(token);
}
window.addEventListener("popstate", onLocationChange);
window.addEventListener("hashchange", onLocationChange);

async function openDroppedFile(items, files, fsa) {
  let handle = null;
  let name = "";
  let handles = [];
  try {
    const handlePromises = fsa ? items.map((item) => item.getAsFileSystemHandle()) : [];
    handles = fsa ? await Promise.all(handlePromises) : [];
  } catch {
    showWarning("Não foi possível abrir o arquivo");
    return;
  }
  const count = fsa ? handles.length : files.length;
  if (count > 1) {
    showWarning("Solte um arquivo por vez");
    return;
  }
  if (count === 0) return;
  if (fsa) {
    handle = handles[0];
    if (!handle || handle.kind !== "file" || !/\.(md|markdown)$/i.test(handle.name)) {
      showWarning("Só arquivos .md ou .markdown");
      return;
    }
    name = handle.name;
  } else {
    if (!/\.(md|markdown)$/i.test(files[0].name)) {
      showWarning("Só arquivos .md ou .markdown");
      return;
    }
    name = files[0].name;
  }

  if (fileHandle === null && view.state.doc.length > 0) {
    const choice = await askUnsaved();
    if (choice === "cancel") return;
    if (choice === "save") downloadCurrent(readOnly && fileName ? fileName : "markdown.md");
  }

  if (fileHandle !== null) {
    const ok = await flushSave();
    if (!ok) return;
  }

  let text;
  if (fsa) {
    const read = await readHandleText(handle);
    if (read.reason === "permission") {
      showWarning("Permissão para salvar negada");
      return;
    }
    if (read.reason === "read") {
      showWarning("Não foi possível abrir o arquivo");
      return;
    }
    text = read.text;
  } else {
    try {
      text = await files[0].text();
    } catch {
      showWarning("Não foi possível abrir o arquivo");
      return;
    }
  }

  cancelSaveTimer();
  saveDirty = false;
  lastWriteFailed = false;
  fileHandle = fsa ? handle : null;
  if (!fsa) currentRoute = null;
  fileName = name;
  readOnly = !fsa;
  const doc = text.replace(/\r\n?/g, "\n");
  openingFile = true;
  try {
    view.setState(EditorState.create({ doc, extensions: editorExtensions }));
  } finally {
    openingFile = false;
  }
  renderOutline();
  renderTasks();
  updateDocCount();
  lastSavedText = doc;
  view.focus();
  showFileStatus(readOnly ? "Somente leitura" : "Salvo");
  if (fsa && (location.protocol === "http:" || location.protocol === "https:")) {
    try {
      await bindHandleToRoute(handle);
    } catch {}
  }
}

window.addEventListener("dragover", (event) => {
  if (!event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
  event.preventDefault();
});

window.addEventListener(
  "drop",
  async (event) => {
    if (!event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    if (dropBusy) return;
    dropBusy = true;
    try {
      const items = [...event.dataTransfer.items];
      const files = [...event.dataTransfer.files];
      const fsa =
        typeof DataTransferItem !== "undefined" &&
        typeof DataTransferItem.prototype.getAsFileSystemHandle === "function";
      await openDroppedFile(items, files, fsa);
    } finally {
      dropBusy = false;
    }
  },
  true,
);

const startupRoute = readStartupRoute();
if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
else if (startupRoute) void openRoute(startupRoute);
