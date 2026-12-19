import { WidgetType } from "@codemirror/view";

export class ColorCodeWidget extends WidgetType {
  constructor(text, css) {
    super();
    this.text = text;
    this.css = css;
  }

  eq(other) {
    return (
      other instanceof ColorCodeWidget &&
      other.text === this.text &&
      other.css === this.css
    );
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-inline-code cm-color-code";
    const swatch = document.createElement("span");
    swatch.className = "cm-color-swatch";
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.backgroundColor = this.css;
    span.append(swatch, document.createTextNode(this.text));
    return span;
  }
}

export class EmojiWidget extends WidgetType {
  constructor(glyph) {
    super();
    this.glyph = glyph;
  }

  eq(other) {
    return other instanceof EmojiWidget && other.glyph === this.glyph;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-emoji";
    span.textContent = this.glyph;
    return span;
  }
}
