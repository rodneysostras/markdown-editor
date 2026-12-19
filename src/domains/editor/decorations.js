import { Decoration } from "@codemirror/view";
import { findAlerts } from "./alerts.js";
import { CodeBlockWidget } from "./code-widget.js";
import { decorateQuoteLines, decorateTree } from "./decoration-rules.js";
import { editorFocused, getTree } from "./editor-state.js";
import { decorateGithubText } from "./github-text.js";
import { tableData } from "./markdown.js";
import { getMermaidEpoch } from "./mermaid.js";
import { TableWidget } from "./table-widget.js";

export { findAlerts } from "./alerts.js";
export { getTree } from "./editor-state.js";

export function selectionTouches(state, from, to, focused = true) {
  if (!focused) return false;
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true;
  }
  return false;
}

function hiddenTable(state, doc, node, focused) {
  const from = doc.lineAt(node.from).from;
  const to = doc.lineAt(node.to).to;
  if (selectionTouches(state, from, to, focused)) return null;
  const data = tableData(doc, node);
  if (!data) return null;
  return {
    from,
    to,
    deco: Decoration.replace({
      widget: new TableWidget(data.rows, data.alignments),
      block: true,
    }).range(from, to),
  };
}

function fenceContent(doc, node) {
  let info = "";
  let code = "";
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === "CodeInfo")
      info = doc.sliceString(child.from, child.to).trim();
    else if (child.name === "CodeText")
      code += doc.sliceString(child.from, child.to);
  }
  return { info, code };
}

function hiddenFence(state, doc, node, focused) {
  const from = doc.lineAt(node.from).from;
  const to = doc.lineAt(node.to).to;
  if (selectionTouches(state, from, to, focused)) return null;
  const { info, code } = fenceContent(doc, node);
  return {
    from,
    to,
    deco: Decoration.replace({
      widget: new CodeBlockWidget(
        info,
        code,
        info.trim().toLowerCase() === "mermaid" ? getMermaidEpoch() : 0,
      ),
      block: true,
    }).range(from, to),
  };
}

export function collectHiddenBlocks(state) {
  const doc = state.doc;
  const hidden = [];
  const focused = state.field(editorFocused, false) ?? true;
  const cursor = getTree(state).cursor();
  const visit = () => {
    const node = cursor.node;
    const hiddenNode = node.name === "Table" || node.name === "FencedCode";
    if (hiddenNode) {
      const block =
        node.name === "Table"
          ? hiddenTable(state, doc, node, focused)
          : hiddenFence(state, doc, node, focused);
      if (block) hidden.push(block);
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

function buildAlertLines(doc, alerts) {
  const alertLines = new Map();
  for (const alert of alerts) {
    const first = doc.lineAt(alert.blockFrom).number;
    const last = doc.lineAt(
      Math.max(alert.blockFrom, alert.blockTo - 1),
    ).number;
    for (let n = first; n <= last; n++) {
      alertLines.set(doc.line(n).from, {
        typeUpper: alert.typeUpper,
        typeLower: alert.typeLower,
        header: n === first,
        end: n === last,
      });
    }
  }
  return alertLines;
}

function createDecorationContext(state) {
  const doc = state.doc;
  const focused = state.field(editorFocused, false) ?? true;
  const hiddenBlocks = collectHiddenBlocks(state);
  const alerts = findAlerts(state);
  const ranges = [];
  const ctx = {
    doc,
    hiddenBlocks,
    ranges,
    quotes: new Map(),
    listLines: new Map(),
    footnoteLines: new Map(),
    alertByBlockFrom: new Map(alerts.map((a) => [a.blockFrom, a])),
    alertByHeaderFrom: new Map(alerts.map((a) => [a.firstLineFrom, a])),
    alertMarkers: alerts.map((a) => ({ from: a.markerFrom, to: a.markerTo })),
    alertLines: buildAlertLines(doc, alerts),
    touches: (from, to) => selectionTouches(state, from, to, focused),
    intersectsHidden: (from, to) =>
      hiddenBlocks.some((h) => from < h.to && to > h.from),
    lineHidden: (pos) => hiddenBlocks.some((h) => pos >= h.from && pos <= h.to),
    childrenOf: (node) => {
      const children = [];
      for (let child = node.firstChild; child; child = child.nextSibling)
        children.push(child);
      return children;
    },
  };
  ctx.mark = (from, to, cls) => {
    if (from < to && !ctx.intersectsHidden(from, to))
      ranges.push(Decoration.mark({ class: cls }).range(from, to));
  };
  ctx.hide = (from, to) => {
    if (from < to && !ctx.intersectsHidden(from, to))
      ranges.push(Decoration.replace({}).range(from, to));
  };
  return ctx;
}

export function buildDecorations(state) {
  const ctx = createDecorationContext(state);
  const tree = getTree(state);
  decorateTree(ctx, tree.cursor());
  decorateGithubText(ctx, tree);
  decorateQuoteLines(ctx);
  for (const block of ctx.hiddenBlocks) ctx.ranges.push(block.deco);
  return Decoration.set(ctx.ranges, true);
}
