import { WidgetType } from "@codemirror/view";
import { buildCodeBlock, renderMermaidInto } from "./mermaid.js";

function revealBlockSource(view, el) {
  if (view.state.readOnly) return;
  const pos = view.posAtDOM(el);
  if (pos != null) {
    view.dispatch({ selection: { anchor: pos + 1 }, scrollIntoView: true });
    view.focus();
  }
}

export class CodeBlockWidget extends WidgetType {
  constructor(info, code, epoch = 0) {
    super();
    this.info = info;
    this.code = code;
    this.epoch = epoch;
    this.isMermaid = info.trim().toLowerCase() === "mermaid";
  }

  eq(other) {
    return (
      other.info === this.info &&
      other.code === this.code &&
      other.epoch === this.epoch
    );
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-block-wrap";
    if (!this.isMermaid) {
      const pre = buildCodeBlock(this.info, this.code);
      pre.addEventListener("click", () => revealBlockSource(view, wrap));
      wrap.appendChild(pre);
      return wrap;
    }
    const root = document.createElement("div");
    root.className = "cm-mermaid-block";
    const loading = document.createElement("span");
    loading.className = "cm-mermaid-loading";
    loading.textContent = "Mermaid…";
    root.appendChild(loading);
    root.addEventListener("click", () => revealBlockSource(view, wrap));
    wrap.appendChild(root);
    void renderMermaidInto(root, this.code, this.epoch, this.info);
    return wrap;
  }
}
