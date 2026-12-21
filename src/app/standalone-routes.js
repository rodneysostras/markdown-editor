import { flushSave } from "../domains/files/autosave.js";
import {
  closeInvalidShare,
  closeNotFound,
  closeShareLimit,
  openInvalidShare,
  openNotFound,
} from "../domains/files/dialog-controls.js";
import {
  applyDocument,
  applySharedDocument,
} from "../domains/files/documents.js";
import { getPersistence } from "../domains/files/persistence.js";
import {
  appRouteUrl,
  decodeSharedRoute,
  getCurrentRoute,
  getHandledHref,
  isSharedRoute,
  readStartupRoute,
  routeFromHash,
  setCurrentRoute,
  setHandledHref,
  setHistoryUrl,
} from "../domains/files/routes.js";
import { resetToEmptyDocument } from "../domains/files/storage.js";
import { listen } from "./lifecycle.js";
import { state } from "./state.js";

export function openSharedRoute(route) {
  const text = decodeSharedRoute(route);
  if (text === null) {
    resetToEmptyDocument();
    openInvalidShare();
    return false;
  }
  closeNotFound();
  closeInvalidShare();
  applySharedDocument(route, text);
  return true;
}

export async function openRoute(route, token = state.navigationToken) {
  const doc = await getPersistence().open(route);
  if (token !== state.navigationToken) return false;
  if (!doc) {
    resetToEmptyDocument();
    openNotFound(route);
    return false;
  }
  applyDocument(doc);
  return true;
}

export function restoreRouteUrl() {
  const route = getCurrentRoute();
  if (!route) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  setHistoryUrl(appRouteUrl(route));
}

export async function handlePopState(token) {
  const route = routeFromHash();
  if (route && route === getCurrentRoute()) return;
  if (state.docId && !state.readOnly) {
    const ok = await flushSave();
    if (token !== state.navigationToken) return;
    if (!ok) {
      restoreRouteUrl();
      return;
    }
  }
  closeShareLimit();
  if (!route) {
    resetToEmptyDocument();
    closeNotFound();
    closeInvalidShare();
    return;
  }
  if (isSharedRoute(route)) {
    closeNotFound();
    closeInvalidShare();
    openSharedRoute(route);
    return;
  }
  closeInvalidShare();
  closeNotFound();
  await openRoute(route, token);
}

export function onLocationChange() {
  if (location.href === getHandledHref()) return;
  setHandledHref(location.href);
  const token = ++state.navigationToken;
  void handlePopState(token);
}

export function initStandaloneRoutes(controller) {
  listen(window, "popstate", onLocationChange);
  listen(window, "hashchange", onLocationChange);
  controller.on("document-open", ({ document: opened }) => {
    if (!opened.id || !opened.name) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    setHistoryUrl(appRouteUrl(opened.id), "push");
    setCurrentRoute(opened.id);
  });
  return {
    start() {
      const startupRoute = readStartupRoute();
      if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute);
      else if (startupRoute) void openRoute(startupRoute);
    },
  };
}
