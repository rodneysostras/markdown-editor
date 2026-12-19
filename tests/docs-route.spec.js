import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { fileUrl, routeUrl, readClipboard } from "./helpers.js";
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

test("1. #/docs.md via HTTP abre guia congelado e renderizado", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    await expect(page.locator(".cm-line.cm-heading").first()).toBeVisible();
    expect(await page.locator(".cm-line.cm-heading").first().textContent()).not.toContain("#");
    await expect(page.locator(".cm-line.cm-alert.cm-alert-header.cm-alert-note")).toHaveCount(1);
    await expect(page.locator(".cm-line.cm-alert.cm-alert-note")).toHaveCount(2);
    await expect(page.locator(".cm-table")).toHaveCount(1);
    await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
    await expect(page.locator("#outline .outline-item").first()).toHaveText("Guia de sintaxe Markdown");
    await page.getByRole("button", { name: "Índice" }).click();
    await expect(page.locator("#outline .outline-item").first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("2. docs.md não pode ser editado e copia markdown exato", async ({ page }) => {
  const errors = collectErrors(page);
  const source = (await readFile("src/domains/docs/guide.md", "utf8")).replace(/\r\n?/g, "\n");
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("texto intruso");
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText("# Hackeado");
    await page.keyboard.press("Control+Z");
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    expect(await page.locator(".cm-content").getAttribute("contenteditable")).toBe("false");
    await page.locator("#copy").click();
    await expect(page.locator("#copy")).toHaveText("Copiado");
    const copied = await readClipboard(page);
    expect(copied).not.toBe("# Hackeado");
    expect(copied).toBe(source);
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("3. file://#/docs.md funciona e reload restaura", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${fileUrl}#/docs.md`);
  await expect(status(page)).toHaveText("docs.md · Somente leitura");
  await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
  await page.reload();
  await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
  await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
  await expect(status(page)).toHaveText("docs.md · Somente leitura");
  expect(errors).toEqual([]);
});

test("4. navegar para #/ limpa e descongela", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await page.evaluate(() => {
      location.hash = "#/";
    });
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
    await expect(status(page)).toHaveText("");
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("editável");
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    expect(await readClipboard(page)).toBe("editável");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
