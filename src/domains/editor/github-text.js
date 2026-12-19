import { Decoration } from "@codemirror/view";
import {
  FOOTNOTE_DEF,
  FOOTNOTE_REF_SOURCE,
  issueBoundariesOk,
  mentionBoundariesOk,
  EDITOR_TOKEN as TOKEN,
} from "./github-text-patterns.js";
import { FootnoteLabelWidget, FootnoteRefWidget } from "./github-widgets.js";

const PROTECTED_NODES = new Set([
  "FencedCode",
  "CodeBlock",
  "InlineCode",
  "HTMLBlock",
  "HTMLTag",
  "Comment",
  "CommentBlock",
  "Escape",
  "Image",
  "Autolink",
  "URL",
  "Table",
]);

function collectProtected(ctx, tree) {
  const intervals = ctx.alertMarkers.map((m) => ({ from: m.from, to: m.to }));
  tree.iterate({
    enter(node) {
      if (PROTECTED_NODES.has(node.name)) {
        intervals.push({ from: node.from, to: node.to });
        return false;
      }
      if (node.name === "Link") {
        const source = ctx.doc.sliceString(node.from, node.to);
        if (!FOOTNOTE_REF_SOURCE.test(source))
          intervals.push({ from: node.from, to: node.to });
        return false;
      }
      if (node.name === "LinkReference") {
        const source = ctx.doc.sliceString(node.from, node.to);
        if (!FOOTNOTE_DEF.test(source))
          intervals.push({ from: node.from, to: node.to });
        return false;
      }
      return undefined;
    },
  });
  return intervals;
}

function overlaps(intervals, from, to) {
  return intervals.some((r) => r.from < to && r.to > from);
}

function unprotected(from, to, intervals) {
  const blocked = intervals
    .filter((r) => r.from < to && r.to > from)
    .map((r) => ({ from: Math.max(r.from, from), to: Math.min(r.to, to) }))
    .sort((a, b) => a.from - b.from);
  const segments = [];
  let pos = from;
  for (const r of blocked) {
    if (r.from > pos) segments.push({ from: pos, to: r.from });
    if (r.to > pos) pos = r.to;
  }
  if (to > pos) segments.push({ from: pos, to });
  return segments;
}

function charAt(ctx, pos) {
  if (pos < 0 || pos >= ctx.doc.length) return "";
  return ctx.doc.sliceString(pos, pos + 1);
}

function decorateToken(ctx, match, start, end) {
  if (match[1] !== undefined) {
    ctx.ranges.push(
      Decoration.replace({ widget: new FootnoteRefWidget(match[1]) }).range(
        start,
        end,
      ),
    );
    return;
  }
  const before = charAt(ctx, start - 1);
  const after = charAt(ctx, end);
  if (match[2] !== undefined) {
    if (!mentionBoundariesOk(before, after)) return;
    ctx.mark(start, end, "cm-mention");
    return;
  }
  if (!issueBoundariesOk(before, after)) return;
  ctx.mark(start, end, "cm-issue-ref");
}

function scanSegment(ctx, from, to) {
  const text = ctx.doc.sliceString(from, to);
  TOKEN.lastIndex = 0;
  let match = TOKEN.exec(text);
  while (match) {
    const start = from + match.index;
    const end = start + match[0].length;
    if (!ctx.touches(start, end) && !ctx.intersectsHidden(start, end))
      decorateToken(ctx, match, start, end);
    match = TOKEN.exec(text);
  }
}

function decorateFootnoteDef(ctx, line, intervals, touched) {
  const match = FOOTNOTE_DEF.exec(line.text);
  if (!match) return false;
  const from = line.from + match.index;
  const to = from + match[0].length;
  if (overlaps(intervals, from, to)) return false;
  if (touched) return true;
  ctx.footnoteLines.set(line.from, true);
  ctx.ranges.push(
    Decoration.replace({ widget: new FootnoteLabelWidget(match[1]) }).range(
      from,
      to,
    ),
  );
  for (const segment of unprotected(to, line.to, intervals))
    scanSegment(ctx, segment.from, segment.to);
  return true;
}

export function decorateGithubText(ctx, tree) {
  const intervals = collectProtected(ctx, tree);
  const { doc } = ctx;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (ctx.lineHidden(line.from)) continue;
    const touched = ctx.touches(line.from, line.to);
    if (decorateFootnoteDef(ctx, line, intervals, touched)) continue;
    if (touched) continue;
    for (const segment of unprotected(line.from, line.to, intervals))
      scanSegment(ctx, segment.from, segment.to);
  }
}
