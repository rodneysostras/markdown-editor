import { initDocsCopyShortcuts } from "../domains/docs/copy-shortcuts.js";
import { initEditor } from "../domains/editor/editor.js";
import { initDialogs } from "../domains/files/dialogs.js";
import {
  initDocuments,
  onDocumentChange,
  openDocsRoute,
  openRoute,
  openSharedRoute,
} from "../domains/files/documents.js";
import {
  isDocsRoute,
  isSharedRoute,
  readStartupRoute,
} from "../domains/files/routes.js";
import { initStorage } from "../domains/files/storage.js";
import {
  applyLayout,
  initLayout,
  updateDocCount,
} from "../domains/layout/layout.js";
import { initTopbar } from "../domains/layout/topbar.js";
import { initOutline, renderOutline } from "../domains/outline/outline.js";
import { initTasks, renderTasks } from "../domains/tasks/tasks.js";
import "./app.css";
import "./pwa.js";

initEditor({ onDocChange: onDocumentChange });
initDocsCopyShortcuts();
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
if (isDocsRoute(startupRoute)) openDocsRoute();
else if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
else if (startupRoute) void openRoute(startupRoute);
