import { WidgetType } from "@codemirror/view";

const ALERT_ICON_PATHS = {
  NOTE: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 4.1a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3zM7.25 7.25h1.5v4.25h-1.5V7.25z",
  TIP: "M8 1.5a4.75 4.75 0 0 0-2.7 8.65c.35.25.55.65.6 1.1h4.2c.05-.45.25-.85.6-1.1A4.75 4.75 0 0 0 8 1.5zM5.6 12h4.8v1H5.6v-1zM6.7 13.5h2.6a1.3 1.3 0 0 1-2.6 0z",
  IMPORTANT: "M2.5 1.5h1.5v13H2.5zM4 2.5h8.4l-1.9 2.9 1.9 2.9H4z",
  WARNING:
    "M8 1.3 15 13.9H1L8 1.3zM7.25 5.5h1.5v4.2h-1.5V5.5zM7.25 10.7h1.5v1.6h-1.5v-1.6z",
  CAUTION: "M5.1 1.5h5.8l3.6 3.6v5.8l-3.6 3.6H5.1l-3.6-3.6V5.1zM5 7.1h6v1.8H5z",
};

export class AlertTitleWidget extends WidgetType {
  constructor(typeUpper, label, readOnly = false) {
    super();
    this.typeUpper = typeUpper;
    this.label = label;
    this.readOnly = readOnly;
  }

  eq(other) {
    return (
      other.typeUpper === this.typeUpper &&
      other.label === this.label &&
      other.readOnly === this.readOnly
    );
  }

  ignoreEvent() {
    return false;
  }

  toDOM(view) {
    const typeLower = this.typeUpper.toLowerCase();
    const title = document.createElement("span");
    title.className = `cm-alert-title cm-alert-title-${typeLower}`;
    if (!view.state.readOnly) {
      title.addEventListener("click", () => {
        if (view.state.readOnly) return;
        const pos = view.posAtDOM(title);
        if (pos == null) return;
        view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
        view.focus();
      });
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "cm-alert-icon");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("d", ALERT_ICON_PATHS[this.typeUpper]);
    svg.appendChild(path);
    title.appendChild(svg);
    title.appendChild(document.createTextNode(this.label));
    return title;
  }
}

export class ImageWidget extends WidgetType {
  constructor(src, alt) {
    super();
    this.src = src;
    this.alt = alt;
  }

  eq(other) {
    return other.src === this.src && other.alt === this.alt;
  }

  toDOM() {
    const img = document.createElement("img");
    img.className = "cm-image";
    img.src = this.src;
    img.alt = this.alt;
    img.loading = "lazy";
    return img;
  }
}

const BULLET_MARKERS = ["•", "◦", "▪"];

export class BulletWidget extends WidgetType {
  constructor(depth = 1) {
    super();
    this.depth = Math.max(0, Math.min(depth - 1, BULLET_MARKERS.length - 1));
  }

  eq(other) {
    return other instanceof BulletWidget && other.depth === this.depth;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-bullet";
    span.textContent = BULLET_MARKERS[this.depth];
    return span;
  }
}

export class HrWidget extends WidgetType {
  eq(other) {
    return other instanceof HrWidget;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-hr";
    return span;
  }
}

export class TaskCheckboxWidget extends WidgetType {
  constructor(checked, pos, readOnly = false) {
    super();
    this.checked = checked;
    this.pos = pos;
    this.readOnly = readOnly;
  }

  eq(other) {
    return (
      other.checked === this.checked &&
      other.pos === this.pos &&
      other.readOnly === this.readOnly
    );
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const readOnly = view.state.readOnly;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "cm-task-checkbox";
    input.setAttribute("aria-label", "Tarefa concluída");
    input.checked = this.checked;
    input.disabled = readOnly;
    if (!readOnly) {
      input.addEventListener("mousedown", (event) => event.preventDefault());
      input.addEventListener("click", () => {
        if (view.state.readOnly) return;
        const pos = view.posAtDOM(input);
        if (pos == null) return;
        const current = view.state.doc.sliceString(pos, pos + 3);
        view.dispatch({
          changes: {
            from: pos,
            to: pos + 3,
            insert: current === "[ ]" ? "[x]" : "[ ]",
          },
        });
      });
    }
    return input;
  }
}
