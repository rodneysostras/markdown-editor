import { localPersistence } from "../domains/files/local-persistence.js";
import { mountMarkdownEditor } from "./index.js";
import "./standalone.css";
import "./pwa.js";
import { initStandaloneRoutes } from "./standalone-routes.js";

const editor = mountMarkdownEditor(document.body, {
  persistence: localPersistence,
  shareLinks: true,
});
const routes = initStandaloneRoutes(editor);
routes.start();
