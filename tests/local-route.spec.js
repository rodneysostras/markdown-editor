import { test, expect } from "@playwright/test";
import { openEditor, disableFsa, dropFile, installDropStub, fileUrl } from "./helpers.js";
import { installOpfsDropStub, readOpfsFile, writeOpfsFile } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const location = msg.location().url || "";
    if (/status of 404/i.test(text) && /\/sw\.js(?:$|\?)/.test(location)) return;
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
    await expect.poll(() => page.url()).toBe(new URL("local/notas.md", server.url).href);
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
    await expect.poll(() => page.url()).toBe(new URL("local/notas.md", server.url).href);
    await expect(page.locator(".cm-line").first()).toHaveText("# A");

    await page.evaluate(() => { window.__opfsDir = "b"; });
    await dropFile(page, "notas.md", "# B");
    await expect.poll(() => page.url()).toBe(new URL("local/notas-2.md", server.url).href);
    await expect(page.locator(".cm-line").first()).toHaveText("# B");

    await page.evaluate(() => { window.__opfsDir = "a"; });
    await dropFile(page, "notas.md", "# A");
    await expect.poll(() => page.url()).toBe(new URL("local/notas.md", server.url).href);
    await expect(page.locator(".cm-line").first()).toHaveText("# A");
    expect(new URL(page.url()).pathname).not.toContain("notas-3.md");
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
    await expect.poll(() => page.url()).toBe(new URL("local/notas.md", server.url).href);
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
