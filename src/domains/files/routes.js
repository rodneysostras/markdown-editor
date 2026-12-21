import LZString from "lz-string";
import { state } from "../../app/state.js";

export function getHandledHref() {
  return state.handledHref;
}

export function setHandledHref(href) {
  state.handledHref = href;
}

export function getCurrentRoute() {
  return state.currentRoute;
}

export function setCurrentRoute(route) {
  state.currentRoute = route;
}

export const DOCS_ROUTE = "docs.md";

export function isDocsRoute(route) {
  return route === DOCS_ROUTE;
}

function hasUnsafeNameChar(name) {
  for (const char of name) {
    const code = char.codePointAt(0);
    if (char === "/" || char === "\\" || code <= 0x1f) return true;
  }
  return false;
}

export function localRouteForName(name) {
  if (typeof name !== "string" || name === "." || name === "..") return null;
  if (!/\.(md|markdown)$/i.test(name)) return null;
  if (hasUnsafeNameChar(name)) return null;
  return `local/${encodeURIComponent(name)}`;
}

export function appRouteUrl(route) {
  return new URL(`#/${route}`, document.baseURI).href;
}

export function setHistoryUrl(url, history = "push") {
  if (url !== location.href) {
    window.history[history === "replace" ? "replaceState" : "pushState"](
      null,
      "",
      url,
    );
  }
  state.handledHref = location.href;
}

export function isLocalRoute(route) {
  if (typeof route !== "string" || !route.startsWith("local/")) return false;
  let name;
  try {
    name = decodeURIComponent(route.slice("local/".length));
  } catch {
    return false;
  }
  return localRouteForName(name) === route;
}

export function routeFromRelativePath(value) {
  if (typeof value !== "string") return null;
  const match = /^local\/([^/]+)$/i.exec(value);
  if (!match) return null;
  let name;
  try {
    name = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return localRouteForName(name);
}

export function routeFromHash(hash = location.hash) {
  if (typeof hash !== "string" || !hash.startsWith("#/")) return null;
  const value = hash.slice(2);
  if (value === DOCS_ROUTE) return DOCS_ROUTE;
  const route = routeFromRelativePath(value);
  if (route) return route;
  if (value.startsWith("shared/")) return value;
  return null;
}

export function textChecksum(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function sharedRouteForText(text) {
  return (
    "shared/" +
    textChecksum(text) +
    "-" +
    LZString.compressToEncodedURIComponent(text)
  );
}

export function isSharedRoute(route) {
  return typeof route === "string" && route.startsWith("shared/");
}

export function decodeSharedRoute(route) {
  if (typeof route !== "string") return null;
  const match = /^shared\/([0-9a-f]{8})-([A-Za-z0-9+$-]*)$/.exec(route);
  if (!match) return null;
  let text;
  try {
    text = LZString.decompressFromEncodedURIComponent(match[2]);
  } catch {
    return null;
  }
  if (typeof text !== "string" || textChecksum(text) !== match[1]) return null;
  return text;
}

export function routeFromPathname(pathname) {
  const basePath = new URL("./", document.baseURI).pathname;
  if (typeof pathname !== "string" || !pathname.startsWith(basePath))
    return null;
  return routeFromRelativePath(pathname.slice(basePath.length));
}

export function readStartupRoute() {
  const isHttp =
    location.protocol === "http:" || location.protocol === "https:";
  const hashRoute = routeFromHash();
  if (hashRoute) return isHttp || isDocsRoute(hashRoute) ? hashRoute : null;
  if (!isHttp) return null;
  const file = new URLSearchParams(location.search).get("file");
  if (file !== null) {
    const route = routeFromRelativePath(file);
    if (route) {
      setHistoryUrl(appRouteUrl(route), "replace");
      return route;
    }
  }
  const route = routeFromPathname(location.pathname);
  if (route) {
    setHistoryUrl(appRouteUrl(route), "replace");
    return route;
  }
  return null;
}
