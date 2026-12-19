import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { StateEffect, StateField } from "@codemirror/state";

export const setEditorFocused = StateEffect.define();
export const refreshPreview = StateEffect.define();
export const freezePreviewRefresh = StateEffect.define();

export const editorFocused = StateField.define({
  create: () => true,
  update: (value, tr) => {
    for (const effect of tr.effects) {
      if (effect.is(setEditorFocused)) return effect.value;
    }
    return value;
  },
});

export function previewFocused(state) {
  return !state.readOnly && (state.field(editorFocused, false) ?? true);
}

export function getTree(state) {
  return ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
}
