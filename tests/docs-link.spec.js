import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import {
  dropFile,
  installDropStub,
  readClipboard,
  routeUrl,
  stubMermaid,
} from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test("ícone de documentação abre #/docs.md congelado", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    const link = page.locator("#docs-link");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "#/docs.md");
    await expect(link).toHaveAttribute("aria-label", "Documentação");
    await expect(link).toHaveAttribute("title", "Documentação");
    expect(await link.locator("svg").getAttribute("width")).toBe("16");
    expect(await link.locator("svg").getAttribute("height")).toBe("16");
    expect(await link.locator("svg").getAttribute("aria-hidden")).toBe("true");
    const box = await link.boundingBox();
    expect(Math.abs(box.width - 28)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - 28)).toBeLessThanOrEqual(1);
    const share = await page.locator("#share").boundingBox();
    const tasks = await page.locator("#tasks-toggle").boundingBox();
    expect(share.x + share.width).toBeLessThanOrEqual(box.x + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(tasks.x + 1);

    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    await page.evaluate(() => { location.hash = "#/"; });
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
    await link.click();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("documento existente pede confirmação antes de abrir docs e Cancelar preserva", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(server.url);
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("# Meu doc\n\nconteúdo");
    const dialog = page.locator("#docs-dialog");
    const link = page.locator("#docs-link");

    await link.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#docs-dialog-title")).toHaveText("Abrir a documentação?");
    await expect(dialog.locator("p")).toContainText("Baixe o markdown");
    await expect(page.locator("#docs-cancel")).toHaveText("Cancelar");
    await expect(page.locator("#docs-download")).toHaveText("Salvar (.md)");
    await expect(page.locator("#docs-continue")).toHaveText("Abrir documentação");
    await expect(page).toHaveURL(server.url);
    await expect(page.locator("#status")).toHaveText("");

    await page.locator("#docs-cancel").click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(server.url);
    await expect(page.locator(".cm-heading").first()).toHaveText("Meu doc");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    expect(await readClipboard(page)).toBe("# Meu doc\n\nconteúdo");

    await link.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator(".cm-heading").first()).toHaveText("Meu doc");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    expect(await readClipboard(page)).toBe("# Meu doc\n\nconteúdo");

    await link.click();
    await expect(dialog).toBeVisible();
    await page.locator("#docs-continue").click();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("arquivo aberto sem edição abre docs sem modal e salva edição pendente", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(server.url);
    await installDropStub(page);
    await dropFile(page, "notas.md", "# Notas");
    await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
    await page.locator("#docs-link").click();
    await expect(page.locator("#docs-dialog")).toBeHidden();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");

    await page.evaluate(() => { location.hash = "#/"; });
    await dropFile(page, "notas.md", "# Notas");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" editado");
    await page.locator("#docs-link").click();
    await expect(page.locator("#docs-dialog")).toBeHidden();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect
      .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
      .toEqual({ name: "notas.md", text: "# Notas editado" });
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("abrir docs a partir de documento longo inicia no topo", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(server.url);
    const longDoc = Array.from(
      { length: 120 },
      (_, i) => `## Seção ${i}\n\nTexto longo da seção ${i}.`,
    ).join("\n\n");
    await installDropStub(page);
    await dropFile(page, "grande.md", longDoc);
    await expect(page.locator("#status")).toHaveText("grande.md · Salvo");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+Home");
    await page.evaluate(() => {
      const scroller = document.querySelector(".cm-scroller");
      scroller.scrollTop = scroller.scrollHeight;
    });
    await expect
      .poll(() =>
        page.locator(".cm-scroller").evaluate((el) => el.scrollTop),
      )
      .toBeGreaterThan(0);

    await page.locator("#docs-link").click();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    await expect
      .poll(() =>
        page.locator(".cm-scroller").evaluate((el) => el.scrollTop),
      )
      .toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("Baixar .md salva o documento atual antes de abrir docs", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(server.url);
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("# Rascunho");
    await page.locator("#docs-link").click();
    await expect(page.locator("#docs-dialog")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#docs-download").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("markdown.md");
    expect(await readFile(await download.path(), "utf8")).toBe("# Rascunho");
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
