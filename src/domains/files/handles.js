import {
  appRouteUrl,
  isLocalRoute,
  localRouteForName,
  setCurrentRoute,
  setHistoryUrl,
} from "./routes.js";

export async function openHandleDb() {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open("markdown-editor", 1);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("handles")) {
        db.createObjectStore("handles", { keyPath: "path" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

export async function getHandle(route) {
  let db = null;
  try {
    db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      let request;
      try {
        request = db
          .transaction("handles", "readonly")
          .objectStore("handles")
          .get(route);
      } catch (error) {
        reject(error);
        return;
      }
      request.onsuccess = () => resolve(request.result?.handle ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export async function persistHandle(route, handle) {
  let db = null;
  try {
    db = await openHandleDb();
    await new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction("handles", "readwrite");
        transaction.objectStore("handles").put({ path: route, handle });
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () =>
        reject(transaction.error || new Error("aborted"));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export async function removeHandle(route) {
  let db = null;
  try {
    db = await openHandleDb();
    await new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction("handles", "readwrite");
        transaction.objectStore("handles").delete(route);
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () =>
        reject(transaction.error || new Error("aborted"));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export async function sameEntry(a, b) {
  try {
    if (a && b && typeof a.isSameEntry === "function")
      return await a.isSameEntry(b);
  } catch {}
  return false;
}

export async function routeForHandle(handle, preferredRoute = null) {
  if (isLocalRoute(preferredRoute)) return preferredRoute;
  if (localRouteForName(handle?.name) === null) return null;
  const extension = /\.(md|markdown)$/i.exec(handle.name)[0];
  const stem = handle.name.slice(0, -extension.length);
  for (let index = 1; ; index++) {
    const name = index === 1 ? handle.name : `${stem}-${index}${extension}`;
    const route = localRouteForName(name);
    if (!route) return null;
    const existing = await getHandle(route);
    if (!existing) return route;
    if (await sameEntry(handle, existing)) return route;
  }
}

export async function bindHandleToRoute(
  handle,
  { preferredRoute = null, history = "push" } = {},
) {
  const route = await routeForHandle(handle, preferredRoute);
  if (!route) return null;
  await persistHandle(route, handle);
  if (location.protocol === "http:" || location.protocol === "https:") {
    setHistoryUrl(appRouteUrl(route), history);
  }
  setCurrentRoute(route);
  return route;
}

export async function requestFilePermission(handle) {
  if (!handle) return false;
  try {
    const hasQuery = typeof handle.queryPermission === "function";
    const hasRequest = typeof handle.requestPermission === "function";
    if (!hasQuery && !hasRequest) return true;
    let permission = "granted";
    if (hasQuery)
      permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission === "prompt" && hasRequest) {
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    return permission === "granted";
  } catch {
    return false;
  }
}

export async function readHandleText(handle) {
  if (!(await requestFilePermission(handle)))
    return { text: null, reason: "permission" };
  try {
    const file = await handle.getFile();
    return { text: await file.text(), reason: null };
  } catch {
    return { text: null, reason: "read" };
  }
}
