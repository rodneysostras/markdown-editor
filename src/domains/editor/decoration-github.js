import { Decoration } from "@codemirror/view";
import { emojiFor } from "./emojis.js";
import { EmojiWidget } from "./github-widgets.js";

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

export function createGithubHandlers(ctx) {
  return {
    Emoji: (node) => decorateEmoji(ctx, node),
  };
}
