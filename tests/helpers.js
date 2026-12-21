import path from "node:path";
import { pathToFileURL } from "node:url";
import LZString from "lz-string";

export const fileUrl = pathToFileURL(path.resolve("dist/index.html")).href;

export function routeUrl(baseUrl, route) {
  return new URL("#/" + route, new URL("./", baseUrl)).href;
}

const MERMAID_URL_PATTERN = "**/mermaid@13.0.0/dist/mermaid.esm.min.mjs";
const MERMAID_STUB_MODULE = `
export default {
  initialize() {},
  async render() {
    return '<svg xmlns="http://www.w3.org/2000/svg"><text>ok</text></svg>';
  },
};
`;

export async function stubMermaid(page) {
  await page.route(MERMAID_URL_PATTERN, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: MERMAID_STUB_MODULE,
    }),
  );
}

export function sharedUrl(baseUrl, text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const checksum = (hash >>> 0).toString(16).padStart(8, "0");
  return routeUrl(baseUrl, `shared/${checksum}-${LZString.compressToEncodedURIComponent(text)}`);
}

export async function openEditor(page) {
  await page.goto(fileUrl);
  await page.locator(".cm-content").click();
}

export async function replaceDoc(page, text) {
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
}

export async function readClipboard(page) {
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
}

export async function installDropStub(page) {
  await page.evaluate(() => {
    window.__writes = [];
    window.__permission = "prompt";
    window.__requestResult = "granted";
    window.__permissionRequests = 0;
    window.__failRead = false;
    window.__failWrites = false;
    window.__writeDelayMs = 0;
    window.__activeWrites = 0;
    window.__maxConcurrentWrites = 0;

    const delay = () =>
      window.__writeDelayMs > 0
        ? new Promise((resolve) => setTimeout(resolve, window.__writeDelayMs))
        : Promise.resolve();

    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: async function () {
        const file = this.getAsFile();
        if (!file) return null;
        return {
          kind: "file",
          name: file.name,
          queryPermission: async () => window.__permission,
          requestPermission: async () => {
            window.__permissionRequests++;
            window.__permission = window.__requestResult;
            return window.__permission;
          },
          getFile: async () => {
            if (window.__failRead) throw new Error("read");
            return file;
          },
          createWritable: async () => {
            window.__activeWrites++;
            window.__maxConcurrentWrites = Math.max(window.__maxConcurrentWrites, window.__activeWrites);
            let text = "";
            let done = false;
            const release = () => {
              if (done) return;
              done = true;
              window.__activeWrites--;
            };
            return {
              write: async (value) => {
                await delay();
                if (window.__failWrites) throw new Error("write");
                text = value;
              },
              close: async () => {
                try {
                  await delay();
                  if (window.__failWrites) throw new Error("write");
                  window.__writes.push({ name: file.name, text });
                } finally {
                  release();
                }
              },
              abort: async () => {
                release();
              },
            };
          },
        };
      },
    });
  });
}

export async function writeOpfsFile(page, dirName, name, content) {
  await page.evaluate(
    async ({ dirName, name, content }) => {
      const root = await navigator.storage.getDirectory();
      const parent = dirName ? await root.getDirectoryHandle(dirName, { create: true }) : root;
      const handle = await parent.getFileHandle(name, { create: true });
      const w = await handle.createWritable();
      await w.write(content);
      await w.close();
    },
    { dirName, name, content },
  );
}

export async function readOpfsFile(page, dirName, name) {
  return page.evaluate(
    async ({ dirName, name }) => {
      const root = await navigator.storage.getDirectory();
      const parent = dirName ? await root.getDirectoryHandle(dirName) : root;
      const handle = await parent.getFileHandle(name);
      const file = await handle.getFile();
      return file.text();
    },
    { dirName, name },
  );
}

export async function installOpfsDropStub(page) {
  await page.evaluate(() => {
    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: async function () {
        const file = this.getAsFile();
        if (!file) return null;
        const root = await navigator.storage.getDirectory();
        const parent = window.__opfsDir
          ? await root.getDirectoryHandle(window.__opfsDir)
          : root;
        return parent.getFileHandle(file.name);
      },
    });
  });
}

export async function installOpfsPickerStub(page, dirName, name) {
  await page.evaluate(async ({ dirName, name }) => {
    window.showOpenFilePicker = async () => {
      const root = await navigator.storage.getDirectory();
      const parent = dirName ? await root.getDirectoryHandle(dirName) : root;
      return [await parent.getFileHandle(name)];
    };
  }, { dirName, name });
}

export async function disableFsa(page) {
  await page.evaluate(() => {
    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: undefined,
    });
  });
}

export async function dropFiles(page, files) {
  await page.evaluate((entries) => {
    const dataTransfer = new DataTransfer();
    for (const { name, content } of entries) {
      dataTransfer.items.add(new File([content], name, { type: "text/markdown" }));
    }
    document
      .querySelector(".cm-content")
      .dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
  }, files);
}

export async function dropFile(page, name, content) {
  await dropFiles(page, [{ name, content }]);
}
