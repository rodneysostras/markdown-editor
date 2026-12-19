import { Decoration } from "@codemirror/view";
import { emojiFor } from "./emojis.js";
import { BrWidget, EmojiWidget } from "./github-widgets.js";
import { closeTagFor, HTML_BR_RE, HTML_PAIR_RE } from "./html-inline.js";

export function decorateEmoji(ctx, node) {
  if (ctx.touches(node.from, node.to)) return false;
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  const shortcode = ctx.doc.sliceString(node.from + 1, node.to - 1);
  const glyph = emojiFor(shortcode);
  if (!glyph) return false;
  ctx.ranges.push(
    Decoration.replace({ widget: new EmojiWidget(glyph) }).range(
      node.from,
      node.to,
    ),
  );
  return false;
}

export function decorateHtmlTag(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  if (ctx.touches(node.from, node.to)) return false;
  const raw = ctx.doc.sliceString(node.from, node.to);
  if (HTML_BR_RE.test(raw)) {
    ctx.ranges.push(
      Decoration.replace({ widget: new BrWidget() }).range(node.from, node.to),
    );
    return false;
  }
  const open = HTML_PAIR_RE.exec(raw);
  if (!open) return false;
  const tag = open[1].toLowerCase();
  const close = closeTagFor(
    node,
    (from, to) => ctx.doc.sliceString(from, to),
    tag,
  );
  if (!close || ctx.touches(node.from, close.to)) return false;
  ctx.hide(node.from, node.to);
  ctx.hide(close.from, close.to);
  ctx.mark(node.to, close.from, `cm-html-${tag}`);
  return false;
}

export function decorateComment(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  if (ctx.touches(node.from, node.to)) return false;
  ctx.ranges.push(Decoration.replace({}).range(node.from, node.to));
  return false;
}

export function decorateCommentBlock(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  if (ctx.touches(node.from, node.to)) return false;
  const raw = ctx.doc.sliceString(node.from, node.to);
  const close = raw.indexOf("-->");
  const commentTo = close === -1 ? node.to : node.from + close + 3;
  const first = ctx.doc.lineAt(node.from).number;
  const last = ctx.doc.lineAt(Math.max(node.from, node.to - 1)).number;
  for (let n = first; n <= last; n++) {
    const line = ctx.doc.line(n);
    if (ctx.lineHidden(line.from)) continue;
    const from = Math.max(line.from, node.from);
    const to = Math.min(line.to, commentTo);
    const outside =
      ctx.doc.sliceString(line.from, from) + ctx.doc.sliceString(to, line.to);
    if (!outside.trim()) {
      ctx.ranges.push(
        Decoration.line({ class: "cm-comment-hidden" }).range(line.from),
      );
      if (line.to > line.from) {
        ctx.ranges.push(Decoration.replace({}).range(line.from, line.to));
      }
    } else if (to > from) {
      ctx.ranges.push(Decoration.replace({}).range(from, to));
    }
  }
  return false;
}

export function createGithubHandlers(ctx) {
  return {
    Emoji: (node) => decorateEmoji(ctx, node),
    HTMLTag: (node) => decorateHtmlTag(ctx, node),
    Comment: (node) => decorateComment(ctx, node),
    CommentBlock: (node) => decorateCommentBlock(ctx, node),
  };
}
