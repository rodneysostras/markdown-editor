export function directChildren(node) {
  const children = [];
  for (let child = node.firstChild; child; child = child.nextSibling)
    children.push(child);
  return children;
}

export function tableRowCells(doc, row, columns) {
  const cells = new Array(columns).fill("");
  const first = row.firstChild;
  const leadingPipe = Boolean(
    first && first.name === "TableDelimiter" && first.from === row.from,
  );
  let delimiters = 0;
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.name === "TableDelimiter") delimiters++;
    else if (child.name === "TableCell") {
      const col = delimiters - (leadingPipe ? 1 : 0);
      if (col >= 0 && col < columns)
        cells[col] = doc.sliceString(child.from, child.to);
    }
  }
  return cells;
}

export function tableData(doc, node) {
  let header = null;
  const body = [];
  for (const child of directChildren(node)) {
    if (child.name === "TableHeader") header = child;
    else if (child.name === "TableRow") body.push(child);
  }
  if (!header) return null;
  const parts = doc
    .sliceString(header.from, header.to)
    .split("|")
    .map((s) => s.trim());
  if (parts[0] === "") parts.shift();
  if (parts.length && parts[parts.length - 1] === "") parts.pop();
  const columns = parts.length;
  if (!columns) return null;
  const rows = [
    tableRowCells(doc, header, columns),
    ...body.map((row) => tableRowCells(doc, row, columns)),
  ];
  const second = doc
    .line(doc.lineAt(node.from).number + 1)
    .text.replace(/^(\s*>\s*)+/, "");
  const delimiters = second.split("|").map((s) => s.trim());
  if (delimiters[0] === "") delimiters.shift();
  if (delimiters.length && delimiters[delimiters.length - 1] === "")
    delimiters.pop();
  const alignments = [];
  for (let i = 0; i < columns; i++) {
    const cell = delimiters[i] ?? "";
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    alignments.push(
      left && right ? "center" : right ? "right" : left ? "left" : null,
    );
  }
  return { rows, alignments };
}
