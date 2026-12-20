import { WidgetType } from "@codemirror/view";
import { renderInline } from "./inline-render.js";

export class TableWidget extends WidgetType {
  constructor(rows, alignments) {
    super();
    this.rows = rows;
    this.alignments = alignments;
  }

  eq(other) {
    return (
      other instanceof TableWidget &&
      JSON.stringify(other.rows) === JSON.stringify(this.rows) &&
      JSON.stringify(other.alignments) === JSON.stringify(this.alignments)
    );
  }

  ignoreEvent() {
    return true;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-table-wrap";
    const table = document.createElement("table");
    table.className = "cm-table";
    const makeCell = (tag, text, index) => {
      const cell = document.createElement(tag);
      const align = this.alignments[index];
      if (tag === "td" && align) cell.style.textAlign = align;
      cell.appendChild(renderInline(text));
      return cell;
    };
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    (this.rows[0] || []).forEach((text, i) => {
      headRow.appendChild(makeCell("th", text, i));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (let r = 1; r < this.rows.length; r++) {
      const tr = document.createElement("tr");
      this.rows[r].forEach((text, i) => {
        tr.appendChild(makeCell("td", text, i));
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    if (!view.state.readOnly) {
      wrap.addEventListener("click", () => {
        if (view.state.readOnly) return;
        const pos = view.posAtDOM(wrap);
        if (pos != null) {
          view.dispatch({
            selection: { anchor: pos + 1 },
            scrollIntoView: true,
          });
          view.focus();
        }
      });
    }
    return wrap;
  }
}
