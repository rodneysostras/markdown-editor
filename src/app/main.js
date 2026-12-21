import {
  initDocuments,
  openRoute,
  openSharedRoute,
} from "../domains/files/documents.js";
import { localPersistence } from "../domains/files/local-persistence.js";
import { isSharedRoute, readStartupRoute } from "../domains/files/routes.js";
import { mountMarkdownEditor } from "./index.js";
import "./standalone.css";
import "./pwa.js";

mountMarkdownEditor(document.body, {
  persistence: localPersistence,
  shareLinks: true,
});
initDocuments();

const startupRoute = readStartupRoute();
if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
else if (startupRoute) void openRoute(startupRoute);
