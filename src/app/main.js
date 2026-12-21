import { initDocsCopyShortcuts } from "../domains/docs/copy-shortcuts.js";
import { localPersistence } from "../domains/files/local-persistence.js";
import { mountMarkdownEditor } from "./index.js";
import "./pwa.js";
import { initStandaloneRoutes } from "./standalone-routes.js";
import "./standalone.css";

const editor = mountMarkdownEditor(document.body, {
  persistence: localPersistence,
  shareLinks: true,
});
initDocsCopyShortcuts();
const routes = initStandaloneRoutes(editor);
routes.start();
