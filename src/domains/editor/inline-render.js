import { colorFromCode } from "./color.js";
import { emojiFor } from "./emojis.js";
import { directChildren } from "./markdown.js";
import { githubParser } from "./markdown-language.js";

const INLINE_TAGS = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "del",
};

const GITHUB_TOKEN =
  /@([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)?)|#(\d+)/g;
const MENTION_BEFORE = /[A-Za-z0-9_/]/;
const ISSUE_BEFORE = /[A-Za-z0-9_/\\]/;
const ISSUE_AFTER = /[A-Za-z0-9_]/;

function appendGithubText(parent, text) {
  GITHUB_TOKEN.lastIndex = 0;
  let pos = 0;
  let match = GITHUB_TOKEN.exec(text);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    const before = start > 0 ? text[start - 1] : "";
    const ok =
      match[1] !== undefined
        ? !MENTION_BEFORE.test(before)
        : !ISSUE_BEFORE.test(before) && !ISSUE_AFTER.test(text[end] ?? "");
    if (ok) {
      if (start > pos)
        parent.appendChild(document.createTextNode(text.slice(pos, start)));
      const span = document.createElement("span");
      span.className = match[1] !== undefined ? "cm-mention" : "cm-issue-ref";
      span.textContent = match[0];
      parent.appendChild(span);
      pos = end;
    }
    match = GITHUB_TOKEN.exec(text);
  }
  if (pos < text.length)
    parent.appendChild(document.createTextNode(text.slice(pos)));
}

function appendInlineChildren(parent, node, text) {
  let pos = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > pos) appendGithubText(parent, text.slice(pos, child.from));
    walkInline(parent, child, text);
    pos = child.to;
  }
  if (node.to > pos) appendGithubText(parent, text.slice(pos, node.to));
}

function appendWrapped(parent, node, text, tag) {
  const el = document.createElement(tag);
  let pos = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > pos) appendGithubText(el, text.slice(pos, child.from));
    walkInline(el, child, text);
    pos = child.to;
  }
  if (node.to > pos) appendGithubText(el, text.slice(pos, node.to));
  parent.appendChild(el);
}

function appendInlineCode(parent, node, text) {
  const marks = directChildren(node).filter((c) => c.name === "CodeMark");
  const value =
    marks.length >= 2
      ? text.slice(marks[0].to, marks[marks.length - 1].from)
      : text.slice(node.from, node.to).replace(/^`+|`+$/g, "");
  const css = colorFromCode(value);
  if (css) {
    const span = document.createElement("span");
    span.className = "cm-inline-code cm-color-code";
    const swatch = document.createElement("span");
    swatch.className = "cm-color-swatch";
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.backgroundColor = css;
    span.append(swatch, document.createTextNode(value));
    parent.appendChild(span);
    return;
  }
  const code = document.createElement("code");
  code.textContent = value;
  parent.appendChild(code);
}

function appendEmoji(parent, node, text) {
  const glyph = emojiFor(text.slice(node.from + 1, node.to - 1));
  if (!glyph) {
    parent.appendChild(document.createTextNode(text.slice(node.from, node.to)));
    return;
  }
  const span = document.createElement("span");
  span.className = "cm-emoji";
  span.textContent = glyph;
  parent.appendChild(span);
}

function appendLink(parent, node, text) {
  const children = directChildren(node);
  const marks = children.filter((c) => c.name === "LinkMark");
  const label = marks.length >= 2 ? text.slice(marks[0].to, marks[1].from) : "";
  const hasTarget = children.some(
    (c) => c.name === "URL" || c.name === "LinkLabel",
  );
  if (!hasTarget && label.startsWith("^")) {
    const sup = document.createElement("sup");
    sup.className = "cm-footnote-ref";
    sup.textContent = label.slice(1);
    parent.appendChild(sup);
    return;
  }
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
  Emoji: appendEmoji,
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
  const tree = githubParser.parse(text);
  const frag = document.createDocumentFragment();
  walkInline(frag, tree.topNode, text);
  return frag;
}
