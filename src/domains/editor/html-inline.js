export const HTML_PAIR_RE = /^<(sub|sup|ins)>$/i;
export const HTML_CLOSE_RE = /^<\/(sub|sup|ins)>$/i;
export const HTML_BR_RE = /^<br\s*\/?>$/i;

export function closeTagFor(node, slice, tag) {
  for (let sib = node.nextSibling; sib; sib = sib.nextSibling) {
    if (sib.name !== "HTMLTag") continue;
    const match = HTML_CLOSE_RE.exec(slice(sib.from, sib.to));
    if (match && match[1].toLowerCase() === tag) return sib;
  }
  return null;
}

export function appendHtmlChildren(container, node, text, appendText, walk) {
  let current = container;
  const stack = [];
  let pos = node.from;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > pos) appendText(current, text.slice(pos, child.from));
    if (child.name === "HTMLTag") {
      const raw = text.slice(child.from, child.to);
      const open = HTML_PAIR_RE.exec(raw);
      if (HTML_BR_RE.test(raw)) {
        current.appendChild(document.createElement("br"));
      } else if (open) {
        const tag = open[1].toLowerCase();
        const close = closeTagFor(child, (a, b) => text.slice(a, b), tag);
        if (!close) {
          current.appendChild(document.createTextNode(raw));
        } else {
          const el = document.createElement(tag);
          current.appendChild(el);
          stack.push({ from: close.from, to: close.to, el });
          current = el;
        }
      } else {
        const top = stack[stack.length - 1];
        if (top && child.from === top.from && child.to === top.to) {
          stack.pop();
          current = stack.length ? stack[stack.length - 1].el : container;
        } else {
          current.appendChild(document.createTextNode(raw));
        }
      }
    } else {
      walk(current, child, text);
    }
    pos = child.to;
  }
  if (node.to > pos) appendText(current, text.slice(pos, node.to));
}
