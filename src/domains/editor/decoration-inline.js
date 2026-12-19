import { Decoration } from "@codemirror/view";
import { colorFromCode } from "./color.js";
import { ColorCodeWidget } from "./github-widgets.js";
import { ImageWidget } from "./inline-widgets.js";

function decorateHeading(ctx, node, level) {
  const line = ctx.doc.lineAt(node.from);
  if (!ctx.lineHidden(line.from)) {
    ctx.ranges.push(
      Decoration.line({ class: `cm-heading cm-h${level}` }).range(line.from),
    );
  }
  if (ctx.touches(node.from, node.to)) return false;
  for (const child of ctx.childrenOf(node)) {
    if (child.name !== "HeaderMark") continue;
    const end =
      ctx.doc.sliceString(child.to, child.to + 1) === " "
        ? child.to + 1
        : child.to;
    ctx.hide(child.from, end);
  }
}

function decorateDelimited(ctx, node, cls, markName) {
  if (ctx.touches(node.from, node.to)) {
    ctx.mark(node.from, node.to, cls);
    return false;
  }
  const marks = ctx.childrenOf(node).filter((child) => child.name === markName);
  if (marks.length < 2) return false;
  for (const m of marks) ctx.hide(m.from, m.to);
  const from = marks[0].to;
  const to = marks[marks.length - 1].from;
  ctx.mark(from, to, cls);
  return (child) => child.from >= from && child.to <= to;
}

function decorateInlineCode(ctx, node) {
  if (ctx.touches(node.from, node.to)) {
    ctx.mark(node.from, node.to, "cm-inline-code");
    return false;
  }
  const marks = ctx
    .childrenOf(node)
    .filter((child) => child.name === "CodeMark");
  if (marks.length < 2) return false;
  const inner = ctx.doc.sliceString(marks[0].to, marks[marks.length - 1].from);
  const css = colorFromCode(inner);
  if (css && !ctx.intersectsHidden(node.from, node.to)) {
    ctx.ranges.push(
      Decoration.replace({ widget: new ColorCodeWidget(inner, css) }).range(
        node.from,
        node.to,
      ),
    );
    return false;
  }
  for (const m of marks) ctx.hide(m.from, m.to);
  ctx.mark(marks[0].to, marks[marks.length - 1].from, "cm-inline-code");
  return false;
}

function decorateLink(ctx, node) {
  if (ctx.alertMarkers.some((m) => node.from >= m.from && node.to <= m.to))
    return false;
  const children = ctx.childrenOf(node);
  const linkMarks = children.filter((child) => child.name === "LinkMark");
  const labelFrom = linkMarks.length >= 2 ? linkMarks[0].to : node.from;
  const labelTo = linkMarks.length >= 2 ? linkMarks[1].from : node.from;
  const label = ctx.doc.sliceString(labelFrom, labelTo);
  const hasTarget =
    linkMarks.length >= 3 ||
    children.some(
      (child) => child.name === "URL" || child.name === "LinkLabel",
    );
  if (!hasTarget && label.startsWith("^")) return false;
  if (ctx.touches(node.from, node.to)) {
    ctx.mark(node.from, node.to, "cm-link");
    return false;
  }
  if (linkMarks.length < 2) return false;
  if (!label || !hasTarget) return false;
  ctx.hide(node.from, labelFrom);
  ctx.hide(labelTo, node.to);
  ctx.mark(labelFrom, labelTo, "cm-link");
  return (child) => child.from >= labelFrom && child.to <= labelTo;
}

function decorateImage(ctx, node) {
  if (ctx.touches(node.from, node.to)) return false;
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  const children = ctx.childrenOf(node);
  const url = children.find((child) => child.name === "URL");
  if (!url) return false;
  const linkMarks = children.filter((child) => child.name === "LinkMark");
  const src = ctx.doc.sliceString(url.from, url.to);
  const alt =
    linkMarks.length >= 2
      ? ctx.doc.sliceString(linkMarks[0].to, linkMarks[1].from)
      : "";
  ctx.ranges.push(
    Decoration.replace({ widget: new ImageWidget(src, alt) }).range(
      node.from,
      node.to,
    ),
  );
  return false;
}

function decorateAutolink(ctx, node) {
  if (ctx.touches(node.from, node.to)) return false;
  const children = ctx.childrenOf(node);
  const url = children.find((child) => child.name === "URL");
  const marks = children.filter((child) => child.name === "LinkMark");
  if (!url || marks.length < 2) return false;
  ctx.hide(marks[0].from, marks[0].to);
  ctx.hide(marks[marks.length - 1].from, marks[marks.length - 1].to);
  ctx.mark(url.from, url.to, "cm-link");
  return false;
}

function decorateBareUrl(ctx, node) {
  if (node.parent && node.parent.name === "Paragraph")
    ctx.mark(node.from, node.to, "cm-link");
  return false;
}

export function createInlineHandlers(ctx) {
  return {
    ATXHeading1: (node) => decorateHeading(ctx, node, 1),
    ATXHeading2: (node) => decorateHeading(ctx, node, 2),
    ATXHeading3: (node) => decorateHeading(ctx, node, 3),
    ATXHeading4: (node) => decorateHeading(ctx, node, 4),
    ATXHeading5: (node) => decorateHeading(ctx, node, 5),
    ATXHeading6: (node) => decorateHeading(ctx, node, 6),
    Emphasis: (node) => decorateDelimited(ctx, node, "cm-em", "EmphasisMark"),
    StrongEmphasis: (node) =>
      decorateDelimited(ctx, node, "cm-strong", "EmphasisMark"),
    Strikethrough: (node) =>
      decorateDelimited(ctx, node, "cm-strike", "StrikethroughMark"),
    InlineCode: (node) => decorateInlineCode(ctx, node),
    Link: (node) => decorateLink(ctx, node),
    Image: (node) => decorateImage(ctx, node),
    Autolink: (node) => decorateAutolink(ctx, node),
    URL: (node) => decorateBareUrl(ctx, node),
    SetextHeading1: () => false,
    SetextHeading2: () => false,
    HTMLBlock: () => false,
    HTMLTag: () => false,
  };
}
