import { StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { buildDecorations } from "./decorations.js";
import {
  editorFocused,
  freezePreviewRefresh,
  refreshPreview,
} from "./editor-state.js";

export const livePreview = StateField.define({
  create: (state) => buildDecorations(state),
  update: (decorations, tr) => {
    const forced = tr.effects.some((effect) => effect.is(refreshPreview));
    // Keep layout stable while the pointer places the caret; keyboard/edit refreshes it.
    const frozen =
      tr.effects.some((effect) => effect.is(freezePreviewRefresh)) ||
      (tr.selection !== null && tr.isUserEvent("select.pointer"));
    if (!tr.docChanged && !forced && frozen) return decorations;
    return tr.docChanged ||
      tr.selection ||
      forced ||
      tr.startState.field(editorFocused, false) !==
        tr.state.field(editorFocused, false)
      ? buildDecorations(tr.state)
      : decorations;
  },
  provide: (f) => EditorView.decorations.from(f),
});
