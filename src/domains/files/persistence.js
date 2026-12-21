/**
 * @typedef {Object} Document
 * @property {string|null} id
 * @property {string} name
 * @property {string} text
 * @property {boolean} readOnly
 */

/**
 * @typedef {Object} ImportResult
 * @property {Document|null} document
 * @property {"permission"|"read"|null} reason
 */

/**
 * @typedef {Object} Persistence
 * @property {(id: string) => Promise<Document|null>} open
 * @property {(options?: {name?: string, text?: string}) => Promise<Document|null>} create
 * @property {(doc: Document, text: string) => Promise<boolean>} save
 * @property {(id: string) => Promise<boolean>} remove
 * @property {(options?: {file?: File|null, handle?: FileSystemFileHandle|null, preferredId?: string|null}) => Promise<ImportResult>} importLocalFile
 */

const REQUIRED = ["open", "create", "save", "remove", "importLocalFile"];
let active = null;

export function assertPersistence(persistence) {
  if (!persistence || typeof persistence !== "object") {
    throw new TypeError("Persistence must be an object");
  }
  for (const name of REQUIRED) {
    if (typeof persistence[name] !== "function") {
      throw new TypeError(`Persistence.${name} must be a function`);
    }
  }
  return persistence;
}

export function setPersistence(persistence) {
  active = assertPersistence(persistence);
  return active;
}

export function getPersistence() {
  if (!active) throw new Error("Persistence not configured");
  return active;
}
