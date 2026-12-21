import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { state } from "../../app/state.js";
import {
  editorFocused,
  freezePreviewRefresh,
  refreshPreview,
  setEditorFocused,
} from "./editor-state.js";
import { livePreview } from "./live-preview.js";
import { githubMarkdown } from "./markdown-language.js";
import { bumpMermaidEpoch } from "./mermaid.js";

let pointerDown = false;
window.addEventListener(
  "pointerdown",
  () => {
    pointerDown = true;
  },
  true,
);
window.addEventListener(
  "pointerup",
  () => {
    pointerDown = false;
  },
  true,
);
window.addEventListener(
  "pointercancel",
  () => {
    pointerDown = false;
  },
  true,
);
window.addEventListener("blur", () => {
  pointerDown = false;
});

export let editorExtensions = [];

const frozenCompartment = new Compartment();
const FROZEN_EXTENSIONS = [
  EditorState.readOnly.of(true),
  EditorView.editable.of(false),
];

export function setEditorFrozen(view, frozen) {
  view.dispatch({
    effects: [
      frozenCompartment.reconfigure(frozen ? FROZEN_EXTENSIONS : []),
      setEditorFocused.of(false),
      refreshPreview.of(null),
    ],
  });
}

function focusHandler(_event, view) {
  if (view.state.readOnly) return;
  if (!view.state.field(editorFocused)) {
    view.dispatch({
      effects: pointerDown
        ? [setEditorFocused.of(true), freezePreviewRefresh.of(null)]
        : setEditorFocused.of(true),
    });
  }
}

function blurHandler(_event, view) {
  if (view.state.field(editorFocused))
    view.dispatch({ effects: setEditorFocused.of(false) });
}

export function initEditor({ onDocChange = () => {} } = {}) {
  editorExtensions = [
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    githubMarkdown,
    editorFocused,
    frozenCompartment.of([]),
    EditorView.domEventHandlers({
      focus: focusHandler,
      blur: blurHandler,
    }),
    livePreview,
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onDocChange(update);
    }),
  ];
  const view = new EditorView({
    doc: "",
    parent: document.getElementById("editor"),
    extensions: editorExtensions,
  });
  state.view = view;
  view.focus();
  const darkSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  darkSchemeQuery.addEventListener("change", () => {
    bumpMermaidEpoch();
    view.dispatch({ effects: refreshPreview.of(null) });
  });
  return view;
}
