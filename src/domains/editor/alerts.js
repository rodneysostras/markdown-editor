import { getTree } from "./editor-state.js";

const ALERT_LABELS = {
  NOTE: "Nota",
  TIP: "Dica",
  IMPORTANT: "Importante",
  WARNING: "Aviso",
  CAUTION: "Cuidado",
};
const ALERT_MARKER_RE =
  /^ {0,3}>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/i;

function alertHasContent(doc, firstLineNumber, lastLineNumber) {
  for (let n = firstLineNumber + 1; n <= lastLineNumber; n++) {
    if (
      doc
        .line(n)
        .text.replace(/^ {0,3}>[ \t]?/, "")
        .trim() !== ""
    )
      return true;
  }
  return false;
}

function alertFromNode(doc, node, match) {
  const firstLine = doc.lineAt(node.from);
  const typeUpper = match[1].toUpperCase();
  const lastLineNumber = doc.lineAt(Math.max(node.from, node.to - 1)).number;
  if (!alertHasContent(doc, firstLine.number, lastLineNumber)) return null;
  const markerFrom =
    firstLine.from + firstLine.text.toLowerCase().indexOf("[!");
  return {
    blockFrom: node.from,
    blockTo: node.to,
    typeUpper,
    typeLower: typeUpper.toLowerCase(),
    label: ALERT_LABELS[typeUpper],
    firstLineFrom: firstLine.from,
    firstLineTo: firstLine.to,
    lastLineFrom: doc.line(lastLineNumber).from,
    markerFrom,
    markerTo: markerFrom + typeUpper.length + 3,
  };
}

export function findAlerts(state) {
  const doc = state.doc;
  const alerts = [];
  const cursor = getTree(state).cursor();
  const visit = () => {
    const node = cursor.node;
    if (node.name === "Blockquote" && node.parent?.name === "Document") {
      const firstLine = doc.lineAt(node.from);
      const match = ALERT_MARKER_RE.exec(firstLine.text);
      if (match) {
        const alert = alertFromNode(doc, node, match);
        if (alert) alerts.push(alert);
      }
    }
    if (cursor.firstChild()) {
      do {
        visit();
      } while (cursor.nextSibling());
      cursor.parent();
    }
  };
  visit();
  return alerts;
}
