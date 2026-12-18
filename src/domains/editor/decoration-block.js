import { Decoration } from "@codemirror/view";
import {
  AlertTitleWidget,
  BulletWidget,
  HrWidget,
  TaskCheckboxWidget,
} from "./inline-widgets.js";

function decorateBlockquote(ctx, node) {
  let depth = 0;
  for (let n = node; n; n = n.parent) {
    if (n.name === "Blockquote") depth++;
  }
  depth = Math.min(depth, 3);
  const first = ctx.doc.lineAt(node.from).number;
  const last = ctx.doc.lineAt(Math.max(node.from, node.to - 1)).number;
  for (let n = first; n <= last; n++) {
    const pos = ctx.doc.line(n).from;
    if (ctx.lineHidden(pos)) continue;
    ctx.quotes.set(pos, Math.max(ctx.quotes.get(pos) ?? 0, depth));
  }
  const alert = ctx.alertByBlockFrom.get(node.from);
  if (
    alert &&
    !ctx.touches(alert.firstLineFrom, alert.firstLineTo) &&
    !ctx.intersectsHidden(alert.markerFrom, alert.markerTo)
  ) {
    ctx.ranges.push(
      Decoration.replace({
        widget: new AlertTitleWidget(alert.typeUpper, alert.label),
      }).range(alert.markerFrom, alert.markerTo),
    );
  }
}

function decorateQuoteMark(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  const headerAlert = ctx.alertByHeaderFrom.get(ctx.doc.lineAt(node.from).from);
  if (
    headerAlert &&
    ctx.touches(headerAlert.firstLineFrom, headerAlert.firstLineTo)
  )
    return false;
  if (ctx.touches(node.from, node.to)) return false;
  const end =
    ctx.doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
  ctx.hide(node.from, end);
  return false;
}

function decorateListMark(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  const item = node.parent;
  if (item?.name !== "ListItem") return false;
  const task = ctx.childrenOf(item).find((child) => child.name === "Task");
  if (task) {
    const marker = ctx
      .childrenOf(task)
      .find((child) => child.name === "TaskMarker");
    if (!marker) return false;
    if (ctx.touches(node.from, node.to)) return false;
    if (ctx.touches(marker.from, marker.to)) return false;
    const end =
      ctx.doc.sliceString(node.to, node.to + 1) === " " ? node.to + 1 : node.to;
    ctx.hide(node.from, end);
    return false;
  }
  if (item.parent?.name !== "BulletList") return false;
  if (ctx.touches(node.from, node.to)) return false;
  ctx.ranges.push(
    Decoration.replace({ widget: new BulletWidget() }).range(
      node.from,
      node.to,
    ),
  );
  return false;
}

function decorateTaskMarker(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  if (ctx.touches(node.from, node.to)) return false;
  const ch = ctx.doc.sliceString(node.from + 1, node.from + 2);
  const checked = ch === "x" || ch === "X";
  ctx.ranges.push(
    Decoration.replace({
      widget: new TaskCheckboxWidget(checked, node.from),
    }).range(node.from, node.to),
  );
  return false;
}

function decorateHorizontalRule(ctx, node) {
  if (ctx.intersectsHidden(node.from, node.to)) return false;
  if (ctx.touches(node.from, node.to)) return false;
  ctx.ranges.push(
    Decoration.replace({ widget: new HrWidget() }).range(node.from, node.to),
  );
  return false;
}

export function createBlockHandlers(ctx) {
  return {
    Table: () => false,
    FencedCode: () => false,
    HorizontalRule: (node) => decorateHorizontalRule(ctx, node),
    Blockquote: (node) => decorateBlockquote(ctx, node),
    QuoteMark: (node) => decorateQuoteMark(ctx, node),
    ListMark: (node) => decorateListMark(ctx, node),
    TaskMarker: (node) => decorateTaskMarker(ctx, node),
  };
}
