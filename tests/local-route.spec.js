import { test, expect } from "@playwright/test";
import { openEditor, disableFsa, dropFile, installDropStub, fileUrl, readClipboard, routeUrl } from "./helpers.js";
import { installOpfsDropStub, installOpfsPickerStub, readOpfsFile, writeOpfsFile } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const location = msg.location().url || "";
    if (/status of 404/i.test(text) && (/\/sw\.js(?:$|\?)/.test(location) || /\/local\/[^/]+$/.test(location))) return;
    errors.push(text);
  });
  return errors;
}

const status = (page) => page.locator("#status");

test("1. drop FSA em HTTP atualiza URL com pushState sem reload e autosave grava no handle", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await page.evaluate(() => { window.__marker = "same-document"; });
    await writeOpfsFile(page, "a", "notas.md", "# Nota");
    await page.evaluate(() => { window.__opfsDir = "a"; });
    await installOpfsDropStub(page);
    await dropFile(page, "notas.md", "# Nota");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    expect(await page.evaluate(() => window.__marker)).toBe("same-document");
    expect(await page.evaluate(() => new URL("./", document.baseURI).href)).toBe(new URL("./", server.url).href);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + fim");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => readOpfsFile(page, "a", "notas.md"), { timeout: 3000 }).toBe("# Nota + fim");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("2. mesmo nome em arquivos diferentes ganha sufixo; mesmo handle reutiliza rota", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "a", "notas.md", "# A");
    await writeOpfsFile(page, "b", "notas.md", "# B");
    await installOpfsDropStub(page);

    await page.evaluate(() => { window.__opfsDir = "a"; });
    await dropFile(page, "notas.md", "# A");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(page.locator(".cm-line").first()).toHaveText("# A");

    await page.evaluate(() => { window.__opfsDir = "b"; });
    await dropFile(page, "notas.md", "# B");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas-2.md"));
    await expect(page.locator(".cm-line").first()).toHaveText("# B");

    await page.evaluate(() => { window.__opfsDir = "a"; });
    await dropFile(page, "notas.md", "# A");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(page.locator(".cm-line").first()).toHaveText("# A");
    expect(page.url()).not.toContain("notas-3.md");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("3. falha ao persistir handle (stub não clonável) não impede abrir, editar e salvar", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await installDropStub(page);
    await dropFile(page, "notas.md", "# Nota");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" x");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect
      .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 3000 })
      .toEqual({ name: "notas.md", text: "# Nota x" });
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("4. drop sem FSA continua somente leitura e não muda a URL", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await installDropStub(page);
    await disableFsa(page);
    await dropFile(page, "nota.md", "# RO");
    await expect(status(page)).toHaveText("nota.md · Somente leitura");
    expect(page.url()).toBe(server.url);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("x");
    await page.waitForTimeout(700);
    await expect(status(page)).toHaveText("nota.md · Somente leitura");
    expect(await page.evaluate(() => window.__writes)).toEqual([]);
    expect(page.url()).toBe(server.url);
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("5. file:// com FSA não reescreve a URL", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Nota");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(page.url()).toBe(fileUrl);
  expect(errors).toEqual([]);
});

test("6. favorito em hash recarrega handle; URLs legadas local e ?file migram para hash", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#not-found-dialog");
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "a", "notas.md", "# Nota");
    await page.evaluate(() => { window.__opfsDir = "a"; });
    await installOpfsDropStub(page);
    await dropFile(page, "notas.md", "# Nota");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));

    await page.reload();
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(status(page)).toHaveText("notas.md · Salvo");
    expect(page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(dialog).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    expect(await readClipboard(page)).toBe("# Nota");

    await page.goto(new URL("local/notas.md", new URL("./", server.url)).href);
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");

    await page.goto(new URL("./?file=local%2Fnotas.md", server.url).href);
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("7. rota sem handle mostra modal de erro, mantém URL e Cancelar fecha", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#not-found-dialog");
  try {
    await page.goto(new URL("local/sumido.md", server.url).href);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("h2")).toHaveText("Arquivo não encontrado");
    await expect(page.locator("#not-found-locate")).toBeVisible();
    await expect(page.locator("#not-found-cancel")).toBeVisible();
    expect(page.url()).toBe(routeUrl(server.url, "local/sumido.md"));

    await page.locator("#not-found-cancel").click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("");
    expect(page.url()).toBe(routeUrl(server.url, "local/sumido.md"));
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("8. handle salvo cujo arquivo foi removido cai na modal", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "a", "apagado.md", "# Apagado");
    await page.evaluate(() => { window.__opfsDir = "a"; });
    await installOpfsDropStub(page);
    await dropFile(page, "apagado.md", "# Apagado");
    await expect(status(page)).toHaveText("apagado.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/apagado.md"));
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle("a");
      await dir.removeEntry("apagado.md");
    });

    await page.reload();
    await expect(page.locator("#not-found-dialog")).toBeVisible();
    expect(page.url()).toBe(routeUrl(server.url, "local/apagado.md"));
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("9. Localizar arquivo com nome diferente vincula, abre e atualiza URL; com nome igual mantém rota", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#not-found-dialog");
  try {
    await page.goto(new URL("local/antigo.md", server.url).href);
    await expect(dialog).toBeVisible();
    await writeOpfsFile(page, "a", "novo.md", "# Novo");
    await installOpfsPickerStub(page, "a", "novo.md");
    await page.locator("#not-found-locate").click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/novo.md"));
    await expect(status(page)).toHaveText("novo.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Novo");

    await page.reload();
    await expect(dialog).toBeHidden();
    await expect(status(page)).toHaveText("novo.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Novo");

    await page.goto(new URL("local/recuperado.md", server.url).href);
    await expect(dialog).toBeVisible();
    await writeOpfsFile(page, "a", "recuperado.md", "# Rec");
    await installOpfsPickerStub(page, "a", "recuperado.md");
    await page.locator("#not-found-locate").click();
    await expect(dialog).toBeHidden();
    expect(page.url()).toBe(routeUrl(server.url, "local/recuperado.md"));
    await expect(status(page)).toHaveText("recuperado.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Rec");

    await page.reload();
    await expect(dialog).toBeHidden();
    await expect(status(page)).toHaveText("recuperado.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Rec");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("10. cancelar picker mantém modal; API ausente avisa e mantém modal", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#not-found-dialog");
  try {
    await page.goto(new URL("local/sumido.md", server.url).href);
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      window.__pickerCalls = 0;
      window.showOpenFilePicker = async () => {
        window.__pickerCalls++;
        throw new DOMException("x", "AbortError");
      };
    });
    await page.locator("#not-found-locate").click();
    await expect.poll(() => page.evaluate(() => window.__pickerCalls)).toBe(1);
    await expect(dialog).toBeVisible();
    await expect(status(page)).toHaveText("");

    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await page.locator("#not-found-locate").click();
    await expect(status(page)).toHaveText("Localizar arquivo não é suportado neste navegador");
    await expect(dialog).toBeVisible();
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("11. popstate reabre arquivos (com flush pendente) e rota não-local limpa o editor", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "", "a.md", "# A");
    await writeOpfsFile(page, "", "b.md", "# B");
    await installOpfsDropStub(page);

    await dropFile(page, "a.md", "# A");
    await expect(status(page)).toHaveText("a.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/a.md"));

    await dropFile(page, "b.md", "# B");
    await expect(status(page)).toHaveText("b.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/b.md"));

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("!");
    await page.evaluate(() => { history.back(); });

    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/a.md"));
    await expect(status(page)).toHaveText("a.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# A");
    await expect.poll(() => readOpfsFile(page, "", "b.md"), { timeout: 3000 }).toBe("# B!");

    await page.evaluate(() => { history.forward(); });
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/b.md"));
    await expect(status(page)).toHaveText("b.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# B!");

    await page.evaluate(() => { history.back(); });
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/a.md"));
    await expect(status(page)).toHaveText("a.md · Salvo");

    await page.evaluate(() => { history.back(); });
    await expect.poll(() => page.url()).toBe(server.url);
    await expect(status(page)).toHaveText("");
    await expect(page.locator(".cm-line").first()).toHaveText("");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("12. rota/query maliciosa não normaliza nem abre modal", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    const url = server.url + "?file=local/..%2Fsegredo.md";
    await page.goto(url);
    await expect(page.locator("#not-found-dialog")).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("");
    expect(page.url()).toBe(url);

    const hashUrl = server.url + "#/local/..%2Fsegredo.md";
    await page.goto(hashUrl);
    await expect(page.locator("#not-found-dialog")).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("");
    expect(page.url()).toBe(hashUrl);
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});

test("13. falha no save pendente em popstate mantém documento, URL e status de falha", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "", "a.md", "# A");
    await writeOpfsFile(page, "", "b.md", "# B");
    await installOpfsDropStub(page);
    await page.evaluate(() => {
      window.__failWrites = false;
      window.__origCreateWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = function (...args) {
        if (window.__failWrites) return Promise.reject(new Error("write"));
        return window.__origCreateWritable.apply(this, args);
      };
    });

    await dropFile(page, "a.md", "# A");
    await expect(status(page)).toHaveText("a.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/a.md"));

    await dropFile(page, "b.md", "# B");
    await expect(status(page)).toHaveText("b.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/b.md"));

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.evaluate(() => { window.__failWrites = true; });
    await page.keyboard.insertText("!");
    await page.evaluate(() => { history.back(); });

    await expect(status(page)).toHaveText("b.md · Falha ao salvar");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/b.md"));
    await expect(page.locator(".cm-line").first()).toHaveText("# B!");
    expect(await readOpfsFile(page, "", "b.md")).toBe("# B");

    await page.evaluate(() => { history.back(); });
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/b.md"));
    await expect(status(page)).toHaveText("b.md · Falha ao salvar");
    await expect(page.locator(".cm-line").first()).toHaveText("# B!");

    await page.evaluate(() => { window.__failWrites = false; });
    await page.keyboard.press("Control+s");
    await expect(status(page)).toHaveText("b.md · Salvo");
    await expect.poll(() => readOpfsFile(page, "", "b.md"), { timeout: 3000 }).toBe("# B!");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});
