import { initEditor } from "../domains/editor/editor.js";
import { initDialogs } from "../domains/files/dialogs.js";
import {
  initDocuments,
  onDocumentChange,
  openRoute,
  openSharedRoute,
} from "../domains/files/documents.js";
import { localPersistence } from "../domains/files/local-persistence.js";
import { setPersistence } from "../domains/files/persistence.js";
import { isSharedRoute, readStartupRoute } from "../domains/files/routes.js";
import { initStorage } from "../domains/files/storage.js";
import {
  applyLayout,
  initLayout,
  updateDocCount,
} from "../domains/layout/layout.js";
import { initTopbar } from "../domains/layout/topbar.js";
import { initOutline, renderOutline } from "../domains/outline/outline.js";
import { initTasks, renderTasks } from "../domains/tasks/tasks.js";
import { setRoot } from "./dom.js";
import { editorTemplate } from "./template.js";
import "./app.css";
import "./standalone.css";
import "./pwa.js";

document.body.classList.add("md-editor");
document.body.insertAdjacentHTML("beforeend", editorTemplate);
setRoot(document.body);

setPersistence(localPersistence);
initEditor({ onDocChange: onDocumentChange });
initLayout();
initOutline();
initTasks();
initTopbar();
renderOutline();
renderTasks();
updateDocCount();
applyLayout();
initStorage();
initDialogs();
initDocuments();

const startupRoute = readStartupRoute();
if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
else if (startupRoute) void openRoute(startupRoute);
