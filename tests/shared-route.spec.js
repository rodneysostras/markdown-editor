import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { sharedUrl, readClipboard } from "./helpers.js";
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

function trickyDoc() {
  let text = "# Doc 3\n\n";
  let x = ((3 + 1) * 2654435761) >>> 0;
  for (let i = 0; i < 80; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    text += String.fromCharCode(32 + (x % 95));
  }
  return text;
}

const status = (page) => page.locator("#status");

test("1. rota compartilhada válida abre snapshot, inclusive vazio, e copia o markdown exato", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    const doc = trickyDoc();
    const url = sharedUrl(server.url, doc);
    const prefixLength = url.indexOf("#/shared/") + "#/shared/".length + 9;
    const payload = url.slice(prefixLength);
    expect(payload).toContain("+");
    expect(payload).toContain("-");

    await page.goto(url);
    await expect(status(page)).toHaveText("Link compartilhado");
    await page.locator("#copy").click();
    await expect(page.locator("#copy")).toHaveText("Copiado");
    expect(await readClipboard(page)).toBe(doc);
    expect(page.url()).toBe(url);

    const emptyUrl = sharedUrl(server.url, "");
    await page.goto(emptyUrl);
    await expect(status(page)).toHaveText("Link compartilhado");
    await expect(page.locator(".cm-line").first()).toHaveText("");
    await expect(page.locator("#copy")).toHaveText("Copiar markdown", { timeout: 3000 });
    await page.locator("#copy").click();
    await expect(page.locator("#copy")).toHaveText("Copiado");
    expect(await readClipboard(page)).toBe("");
    expect(page.url()).toBe(emptyUrl);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("2. editar shared não sincroniza URL; Ctrl+S baixa markdown.md e reload restaura snapshot", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    const doc = "# Original\n\n**forte**";
    const url = sharedUrl(server.url, doc);
    await page.goto(url);
    await expect(status(page)).toHaveText("Link compartilhado");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + edit");
    await page.waitForTimeout(700);
    expect(page.url()).toBe(url);

    const downloadPromise = page.waitForEvent("download", { timeout: 3000 });
    await page.keyboard.press("Control+S");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("markdown.md");
    expect(await readFile(await download.path(), "utf8")).toBe(doc + " + edit");
    await expect(status(page)).toHaveText("Download iniciado");

    await page.locator("#share").click();
    await expect(status(page)).toHaveText("Link copiado");
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, doc + " + edit"));

    await page.reload();
    await expect(page.locator(".cm-line").first()).toHaveText("# Original");
    await expect(status(page)).toHaveText("Link compartilhado");
    expect(page.url()).toBe(url);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("2b. edição em shared mostra aviso vermelho, some ao desfazer e volta após aviso temporário", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.emulateMedia({ colorScheme: "light" });
    const doc = "# Original\n\n**forte**";
    await page.goto(sharedUrl(server.url, doc));
    await expect(status(page)).toHaveText("Link compartilhado");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + edit");
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva");
    const alert = status(page).locator(".status-alert");
    await expect(alert).toHaveText("Edição não foi salva");
    expect(await alert.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(181, 83, 83)");

    await page.keyboard.press("Control+Z");
    await expect(status(page)).toHaveText("Link compartilhado");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);

    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + edit");
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva");
    await page.locator("#share").click();
    await expect(status(page)).toHaveText("Link copiado");
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, doc + " + edit"));
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva", { timeout: 4000 });
    await expect(status(page).locator(".status-alert")).toHaveText("Edição não foi salva");

    await page.evaluate(() => { location.hash = "#/"; });
    await expect(status(page)).toHaveText("");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("3. link truncado/malformado mostra modal e não abre documento parcial", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#invalid-share-dialog");
  try {
    const url = sharedUrl(server.url, "# Original\n\n**forte**");
    const prefixLength = url.indexOf("#/shared/") + "#/shared/".length + 9;
    const payload = url.slice(prefixLength);
    const bad = url.slice(0, prefixLength) + payload.slice(0, Math.floor(payload.length / 2));

    await page.goto(bad);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("h2")).toHaveText("Link inválido ou truncado");
    await expect(dialog.locator("p")).toHaveText("Não foi possível abrir o documento compartilhado.");
    await expect(page.locator(".cm-line").first()).toHaveText("");
    await expect(status(page)).toHaveText("");
    expect(page.url()).toBe(bad);

    await page.locator("#invalid-share-close").click();
    await expect(dialog).toBeHidden();

    await page.goto(server.url + "#/shared/nada");
    await expect(dialog).toBeVisible();
    expect(page.url()).toBe(server.url + "#/shared/nada");
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("4. hashchange/popstate alternam shared e limpam ao voltar para #/", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await page.evaluate((hash) => {
      location.hash = hash;
    }, new URL(sharedUrl(server.url, "# Um\n\n**a**")).hash);
    await expect(page.locator(".cm-line").first()).toHaveText("# Um");
    await expect(status(page)).toHaveText("Link compartilhado");

    await page.evaluate((hash) => {
      location.hash = hash;
    }, new URL(sharedUrl(server.url, "# Dois\n\n**b**")).hash);
    await expect(page.locator(".cm-line").first()).toHaveText("# Dois");

    await page.goBack();
    await expect(page.locator(".cm-line").first()).toHaveText("# Um");
    await page.goForward();
    await expect(page.locator(".cm-line").first()).toHaveText("# Dois");

    await page.evaluate(() => {
      location.hash = "#/";
    });
    await expect(page.locator(".cm-line").first()).toHaveText("");
    await expect(status(page)).toHaveText("");
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});
