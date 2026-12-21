function defaultState() {
  return {
    view: null,
    currentRoute: null,
    handledHref: location.href,
    docId: null,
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

let generation = 0;

export function currentGeneration() {
  return generation;
}

export function resetState() {
  state.unsavedResolve?.("cancel");
  Object.assign(state, defaultState());
  generation++;
}
