import { Decoration } from "@codemirror/view";
import { createBlockHandlers } from "./decoration-block.js";
import { createGithubHandlers } from "./decoration-github.js";
import { createInlineHandlers } from "./decoration-inline.js";

function createHandlers(ctx) {
  return {
    ...createInlineHandlers(ctx),
    ...createGithubHandlers(ctx),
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

function lineClasses(ctx, pos) {
  const classes = [];
  const depth = ctx.quotes.get(pos);
  if (depth) {
    classes.push("cm-blockquote", `cm-blockquote-${depth}`);
    const alert = ctx.alertLines.get(pos);
    if (alert) {
      classes.push("cm-alert", `cm-alert-${alert.typeLower}`);
      if (alert.header) classes.push("cm-alert-header");
      if (alert.end) classes.push("cm-alert-end");
    }
  }
  const listDepth = ctx.listLines.get(pos);
  if (listDepth) classes.push("cm-list-item", `cm-list-depth-${listDepth}`);
  if (ctx.footnoteLines.get(pos)) classes.push("cm-footnote-def");
  return classes.join(" ");
}

export function decorateQuoteLines(ctx) {
  const positions = new Set([
    ...ctx.quotes.keys(),
    ...ctx.listLines.keys(),
    ...ctx.footnoteLines.keys(),
  ]);
  for (const pos of positions) {
    if (ctx.lineHidden(pos)) continue;
    const cls = lineClasses(ctx, pos);
    if (cls) ctx.ranges.push(Decoration.line({ class: cls }).range(pos));
  }
}
