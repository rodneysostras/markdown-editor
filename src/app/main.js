import { editorTemplate } from "./template.js";
import "./app.css";
import "./standalone.css";
import "./pwa.js";

document.body.classList.add("md-editor");
document.body.insertAdjacentHTML("beforeend", editorTemplate);

const [
  { initEditor },
  { initDialogs },
  { initDocuments, onDocumentChange, openRoute, openSharedRoute },
  { isSharedRoute, readStartupRoute },
  { initStorage },
  { applyLayout, initLayout, updateDocCount },
  { initTopbar },
  { initOutline, renderOutline },
  { initTasks, renderTasks },
] = await Promise.all([
  import("../domains/editor/editor.js"),
  import("../domains/files/dialogs.js"),
  import("../domains/files/documents.js"),
  import("../domains/files/routes.js"),
  import("../domains/files/storage.js"),
  import("../domains/layout/layout.js"),
  import("../domains/layout/topbar.js"),
  import("../domains/outline/outline.js"),
  import("../domains/tasks/tasks.js"),
]);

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
