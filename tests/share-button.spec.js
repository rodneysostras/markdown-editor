import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, readClipboard, sharedUrl, fileUrl } from "./helpers.js";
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

function makeLargeDoc(lines) {
  return Array.from({ length: lines }, (_, i) =>
    "- item " + i + " " + "abcdefghij".split("").map((_, j) =>
      String.fromCharCode(97 + ((i * 31 + j * 17) % 26))).join("")
  ).join("\n");
}

const status = (page) => page.locator("#status");

test("1. botão de avião no header copia link do conteúdo atual", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    const share = page.locator("#share");
    await expect(share).toBeVisible();
    await expect(page.getByRole("button", { name: "Compartilhar" })).toBeVisible();
    await expect(share).toHaveAttribute("title", "Compartilhar");
    expect(await share.locator("svg path").count()).toBeGreaterThan(0);
    const box = await share.boundingBox();
    expect(Math.abs(box.width - 28)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - 28)).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(48);
    const copy = await page.locator("#copy").boundingBox();
    const tasksToggle = await page.locator("#tasks-toggle").boundingBox();
    expect(copy.x + copy.width).toBeLessThanOrEqual(box.x);
    expect(box.x + box.width).toBeLessThanOrEqual(tasksToggle.x);

    await page.locator(".cm-content").click();
    const doc1 = "# Título\n\n**forte**";
    await replaceDoc(page, doc1);
    await share.click();
    await expect(status(page)).toHaveText("Link copiado");
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, doc1));
    expect(page.url()).toBe(server.url);

    await page.locator(".cm-content").click();
    const doc2 = "# Outro\n\n- [x] ok";
    await replaceDoc(page, doc2);
    await share.click();
    await expect(status(page)).toHaveText("Link copiado");
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, doc2));
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("1b. cópia bem-sucedida pinta o avião de verde e mostra tooltip por 2s", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    await page.locator(".cm-content").click();
    await replaceDoc(page, "# Feedback");
    const share = page.locator("#share");
    const tooltip = page.locator("#share-tooltip");
    await expect(share).not.toHaveClass(/copied/);
    await expect(tooltip).toBeHidden();

    await share.click();
    await expect(share).toHaveClass(/copied/);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText("Link copiado para o clipboard");
    await expect(share).toHaveAttribute("aria-describedby", "share-tooltip");
    expect(await share.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(26, 127, 55)");
    const buttonBox = await share.boundingBox();
    const tooltipBox = await tooltip.boundingBox();
    expect(tooltipBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height);
    expect(tooltipBox.x).toBeGreaterThanOrEqual(0);
    expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(1000);
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, "# Feedback"));

    await page.waitForTimeout(1100);
    await share.click();
    await page.waitForTimeout(1100);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toBeHidden({ timeout: 1500 });
    await expect(share).not.toHaveClass(/copied/);
    await expect(share).not.toHaveAttribute("aria-describedby", /share-tooltip/);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("2. link entre 2.001 e 32.000 copia com aviso de link longo", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    const doc = makeLargeDoc(500);
    const expected = sharedUrl(server.url, doc);
    expect(expected.length).toBeGreaterThan(2000);
    expect(expected.length).toBeLessThanOrEqual(32000);
    await page.locator(".cm-content").click();
    await replaceDoc(page, doc);
    await page.locator("#share").click();
    await expect(status(page)).toHaveText("Link copiado · pode falhar em alguns apps");
    expect(await readClipboard(page)).toBe(expected);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("3. link acima de 32.000 não copia, abre modal e Baixar .md baixa o markdown", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#share-limit-dialog");
  try {
    await page.goto(server.url);
    const doc = makeLargeDoc(6000);
    const expected = sharedUrl(server.url, doc);
    expect(expected.length).toBeGreaterThan(32000);
    // shortcut: keyboard.insertText over 6k lines takes minutes; paste inserts same markdown in one transaction, upgrade if editor paste diverges from typing
    await page.evaluate((text) => navigator.clipboard.writeText(text), doc);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+V");
    await page.evaluate(() => navigator.clipboard.writeText("SENTINEL"));
    let downloads = 0;
    page.on("download", () => downloads++);

    await page.locator("#share").click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("h2")).toHaveText("Documento grande demais para link");
    await expect(dialog.locator("p")).toHaveText(
      "O link passaria de 32.000 caracteres e pode não abrir em navegadores ou apps de mensagem. Baixe o arquivo .md para compartilhar.",
    );
    expect(await readClipboard(page)).toBe("SENTINEL");

    await page.locator("#share-limit-cancel").click();
    await expect(dialog).toBeHidden();
    expect(downloads).toBe(0);

    await page.locator("#share").click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(downloads).toBe(0);

    await page.locator("#share").click();
    await expect(dialog).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#share-limit-download").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("markdown.md");
    await expect(status(page)).toHaveText("Download iniciado");
    await expect(dialog).toBeHidden();
    expect(await readFile(await download.path(), "utf8")).toBe(doc);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("4. falha ao copiar link avisa", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await page.locator(".cm-content").click();
    await replaceDoc(page, "# Doc");
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: () => Promise.reject(new Error("denied")),
        configurable: true,
      });
    });
    await page.locator("#share").click();
    await expect(status(page)).toHaveText("Não foi possível copiar o link");
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});

test("5. file:// recusa compartilhar por link sem tocar no clipboard", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# Offline");
  await page.evaluate(() => {
    window.__shareWrites = 0;
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async () => {
        window.__shareWrites++;
      },
      configurable: true,
    });
  });
  await page.locator("#share").click();
  await expect(status(page)).toHaveText("Compartilhar link requer abrir o editor por HTTP(S)");
  expect(await page.evaluate(() => window.__shareWrites)).toBe(0);
  expect(page.url()).toBe(fileUrl);
  await expect(page.locator("#share-limit-dialog")).toBeHidden();
  await expect(page.locator("#invalid-share-dialog")).toBeHidden();
  await expect(page.locator("#unsaved-dialog")).toBeHidden();
  await expect(page.locator("#not-found-dialog")).toBeHidden();
  expect(errors).toEqual([]);
});

test("6. modal de limite fecha ao voltar no histórico e mostra o documento da rota anterior", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#share-limit-dialog");
  try {
    const previous = "# Anterior\n\n**ok**";
    await page.goto(sharedUrl(server.url, previous));
    await expect(page.locator(".cm-line").first()).toHaveText("# Anterior");

    await page.goto(server.url);
    const doc = makeLargeDoc(6000);
    expect(sharedUrl(server.url, doc).length).toBeGreaterThan(32000);
    // shortcut: keyboard.insertText over 6k lines takes minutes; paste inserts same markdown in one transaction, upgrade if editor paste diverges from typing
    await page.evaluate((text) => navigator.clipboard.writeText(text), doc);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+V");
    await page.evaluate(() => navigator.clipboard.writeText("SENTINEL"));
    let downloads = 0;
    page.on("download", () => downloads++);

    await page.locator("#share").click();
    await expect(dialog).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(dialog).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("# Anterior");
    expect(downloads).toBe(0);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});
