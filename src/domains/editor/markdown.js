import { markdownLanguage } from "@codemirror/lang-markdown";

export function directChildren(node) {
  const children = [];
  for (let child = node.firstChild; child; child = child.nextSibling)
    children.push(child);
  return children;
}

const INLINE_TAGS = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "del",
};

function appendInlineChildren(parent, node, text) {
  let pos = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > pos)
      parent.appendChild(document.createTextNode(text.slice(pos, child.from)));
    walkInline(parent, child, text);
    pos = child.to;
  }
  if (node.to > pos)
    parent.appendChild(document.createTextNode(text.slice(pos, node.to)));
}

function appendWrapped(parent, node, text, tag) {
  const el = document.createElement(tag);
  let pos = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > pos)
      el.appendChild(document.createTextNode(text.slice(pos, child.from)));
    walkInline(el, child, text);
    pos = child.to;
  }
  if (node.to > pos)
    el.appendChild(document.createTextNode(text.slice(pos, node.to)));
  parent.appendChild(el);
}

function appendInlineCode(parent, node, text) {
  const code = document.createElement("code");
  const marks = directChildren(node).filter((c) => c.name === "CodeMark");
  code.textContent =
    marks.length >= 2
      ? text.slice(marks[0].to, marks[marks.length - 1].from)
      : text.slice(node.from, node.to).replace(/^`+|`+$/g, "");
  parent.appendChild(code);
}

function appendLink(parent, node, text) {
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
}

function appendImage(parent, node, text) {
  const children = directChildren(node);
  const marks = children.filter((c) => c.name === "LinkMark");
  const url = children.find((c) => c.name === "URL");
  const img = document.createElement("img");
  img.className = "cm-image";
  img.alt = marks.length >= 2 ? text.slice(marks[0].to, marks[1].from) : "";
  if (url) img.src = text.slice(url.from, url.to);
  img.loading = "lazy";
  parent.appendChild(img);
}

function appendAutolink(parent, node, text) {
  const url = directChildren(node).find((c) => c.name === "URL");
  const span = document.createElement("span");
  span.className = "cm-link";
  span.textContent = url
    ? text.slice(url.from, url.to)
    : text.slice(node.from, node.to).replace(/^<|>$/g, "");
  parent.appendChild(span);
}

function appendUrl(parent, node, text) {
  const span = document.createElement("span");
  span.className = "cm-link";
  span.textContent = text.slice(node.from, node.to);
  parent.appendChild(span);
}

const INLINE_HANDLERS = {
  InlineCode: appendInlineCode,
  Link: appendLink,
  Image: appendImage,
  Autolink: appendAutolink,
  URL: appendUrl,
};

function walkInline(parent, node, text) {
  if (node.name === "Document" || node.name === "Paragraph") {
    appendInlineChildren(parent, node, text);
    return;
  }
  if (node.name === "EmphasisMark" || node.name === "StrikethroughMark") return;
  const tag = INLINE_TAGS[node.name];
  if (tag) {
    appendWrapped(parent, node, text, tag);
    return;
  }
  const handler = INLINE_HANDLERS[node.name];
  if (handler) {
    handler(parent, node, text);
    return;
  }
  parent.appendChild(document.createTextNode(text.slice(node.from, node.to)));
}

export function renderInline(text) {
  const tree = markdownLanguage.parser.parse(text);
  const frag = document.createDocumentFragment();
  walkInline(frag, tree.topNode, text);
  return frag;
}

export function tableRowCells(doc, row, columns) {
  const cells = new Array(columns).fill("");
  const first = row.firstChild;
  const leadingPipe = Boolean(
    first && first.name === "TableDelimiter" && first.from === row.from,
  );
  let delimiters = 0;
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.name === "TableDelimiter") delimiters++;
    else if (child.name === "TableCell") {
      const col = delimiters - (leadingPipe ? 1 : 0);
      if (col >= 0 && col < columns)
        cells[col] = doc.sliceString(child.from, child.to);
    }
  }
  return cells;
}

export function tableData(doc, node) {
  let header = null;
  const body = [];
  for (const child of directChildren(node)) {
    if (child.name === "TableHeader") header = child;
    else if (child.name === "TableRow") body.push(child);
  }
  if (!header) return null;
  const parts = doc
    .sliceString(header.from, header.to)
    .split("|")
    .map((s) => s.trim());
  if (parts[0] === "") parts.shift();
  if (parts.length && parts[parts.length - 1] === "") parts.pop();
  const columns = parts.length;
  if (!columns) return null;
  const rows = [
    tableRowCells(doc, header, columns),
    ...body.map((row) => tableRowCells(doc, row, columns)),
  ];
  const second = doc
    .line(doc.lineAt(node.from).number + 1)
    .text.replace(/^(\s*>\s*)+/, "");
  const delimiters = second.split("|").map((s) => s.trim());
  if (delimiters[0] === "") delimiters.shift();
  if (delimiters.length && delimiters[delimiters.length - 1] === "")
    delimiters.pop();
  const alignments = [];
  for (let i = 0; i < columns; i++) {
    const cell = delimiters[i] ?? "";
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    alignments.push(
      left && right ? "center" : right ? "right" : left ? "left" : null,
    );
  }
  return { rows, alignments };
}
