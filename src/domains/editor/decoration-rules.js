import { Decoration } from "@codemirror/view";
import { createBlockHandlers } from "./decoration-block.js";
import { createInlineHandlers } from "./decoration-inline.js";

function createHandlers(ctx) {
  return {
    ...createInlineHandlers(ctx),
    ...createBlockHandlers(ctx),
  };
}

function walkTree(cursor, handlers) {
  const node = cursor.node;
  const handler = handlers[node.name];
  const filter = handler ? handler(node) : undefined;
  if (filter === false) return;
  if (!cursor.firstChild()) return;
  do {
    if (!filter || filter(cursor.node)) walkTree(cursor, handlers);
  } while (cursor.nextSibling());
  cursor.parent();
}

export function decorateTree(ctx, cursor) {
  walkTree(cursor, createHandlers(ctx));
}

export function decorateQuoteLines(ctx) {
  for (const [pos, depth] of ctx.quotes) {
    if (ctx.lineHidden(pos)) continue;
    const alert = ctx.alertLines.get(pos);
    const cls = alert
      ? `cm-blockquote cm-blockquote-${depth} cm-alert cm-alert-${alert.typeLower}${alert.header ? " cm-alert-header" : ""}${alert.end ? " cm-alert-end" : ""}`
      : `cm-blockquote cm-blockquote-${depth}`;
    ctx.ranges.push(Decoration.line({ class: cls }).range(pos));
  }
}
