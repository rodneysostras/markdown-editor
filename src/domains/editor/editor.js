import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorView, keymap } from "@codemirror/view";
import { byId } from "../../app/dom.js";
import { listen, onCleanup } from "../../app/lifecycle.js";
import { state } from "../../app/state.js";
import {
  editorFocused,
  freezePreviewRefresh,
  refreshPreview,
  setEditorFocused,
} from "./editor-state.js";
import { livePreview } from "./live-preview.js";
import { bumpMermaidEpoch } from "./mermaid.js";

let pointerDown = false;

export let editorExtensions = [];

function focusHandler(_event, view) {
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

function trackPointer() {
  pointerDown = false;
  listen(
    window,
    "pointerdown",
    () => {
      pointerDown = true;
    },
    true,
  );
  listen(
    window,
    "pointerup",
    () => {
      pointerDown = false;
    },
    true,
  );
  listen(
    window,
    "pointercancel",
    () => {
      pointerDown = false;
    },
    true,
  );
  listen(window, "blur", () => {
    pointerDown = false;
  });
}

export function initEditor({ onDocChange = () => {} } = {}) {
  trackPointer();
  editorExtensions = [
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    markdown({
      base: markdownLanguage,
      addKeymap: false,
      pasteURLAsLink: false,
    }),
    editorFocused,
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
    parent: byId("editor"),
    extensions: editorExtensions,
  });
  state.view = view;
  view.focus();
  const darkSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  listen(darkSchemeQuery, "change", () => {
    bumpMermaidEpoch();
    view.dispatch({ effects: refreshPreview.of(null) });
  });
  onCleanup(() => view.destroy());
  return view;
}
