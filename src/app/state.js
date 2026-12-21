function defaultState() {
  return {
    view: null,
    currentRoute: null,
    handledHref: location.href,
    fileHandle: null,
    fileName: "",
    readOnly: false,
    openingFile: false,
    dropBusy: false,
    currentFileStatus: "",
    currentStatusAlert: "",
    warningTimer: null,
    unsavedResolve: null,
    lastSavedText: "",
    lastWriteFailed: false,
    saveTimer: null,
    saveToken: 0,
    saveDirty: false,
    writeLoop: null,
    savingPromise: null,
    missingRoute: null,
    navigationToken: 0,
  };
}

export const state = defaultState();

export function resetState() {
  Object.assign(state, defaultState());
}
