import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import {
  fileUrl,
  routeUrl,
  readClipboard,
  installDropStub,
  dropFile,
  stubMermaid,
} from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

test.use({ viewport: { width: 1280, height: 12000 } });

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
    await stubMermaid(page);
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
    await stubMermaid(page);
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("texto intruso");
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText("# Hackeado");
    await page.keyboard.press("Control+Z");
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    await expect.poll(() => readClipboard(page)).toBe(source);
    const rendered = (await page.locator(".cm-line").allTextContents()).join("\n");
    expect(rendered).not.toContain("# Guia");
    expect(rendered).not.toContain("```");
    await page.locator("#copy").click();
    await expect(page.locator("#copy")).toHaveText("Copiado");
    const copied = await readClipboard(page);
    expect(copied).toBe(source);
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("3. file://#/docs.md funciona e reload restaura", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page);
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
    await stubMermaid(page);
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

test("5. widgets e drawer de tarefas ficam congelados", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    const inlineBoxes = page.locator("input.cm-task-checkbox");
    await expect(inlineBoxes).toHaveCount(2);
    await expect(inlineBoxes.nth(0)).toBeDisabled();
    await expect(inlineBoxes.nth(0)).not.toBeChecked();
    await expect(inlineBoxes.nth(1)).toBeDisabled();
    await expect(inlineBoxes.nth(1)).toBeChecked();
    await inlineBoxes.nth(0).click({ force: true });
    await expect(page.locator("input.cm-task-checkbox").nth(0)).not.toBeChecked();

    const code = page.locator("pre.cm-code-block");
    const titles = page.locator(".cm-alert-title");
    const tables = page.locator("table.cm-table");
    const codeCount = await code.count();
    const titleCount = await titles.count();
    const tableCount = await tables.count();
    expect(codeCount).toBeGreaterThan(0);
    expect(titleCount).toBeGreaterThan(0);
    expect(tableCount).toBeGreaterThan(0);
    await expect(code.first()).toBeVisible();
    await code.first().click();
    await expect(code).toHaveCount(codeCount);
    await tables.first().click();
    await expect(tables).toHaveCount(tableCount);
    await titles.first().click();
    await expect(titles).toHaveCount(titleCount);
    const revealed = (await page.locator(".cm-line").allTextContents()).join("\n");
    expect(revealed).not.toContain("# Guia");
    expect(revealed).not.toContain("[!NOTE]");
    expect(revealed).not.toContain("```");
    expect(revealed).not.toContain("| Sintaxe");

    await page.getByRole("button", { name: "Tarefas" }).click();
    await expect(page.locator("#tasks")).toHaveClass(/\bopen\b/);
    const drawerBoxes = page.locator("#tasks input.tasks-checkbox");
    await expect(drawerBoxes).toHaveCount(2);
    await expect(drawerBoxes.nth(0)).toBeInViewport();
    await expect(drawerBoxes.nth(0)).toBeDisabled();
    await expect(drawerBoxes.nth(1)).toBeDisabled();
    await drawerBoxes.nth(0).scrollIntoViewIfNeeded();
    await drawerBoxes.nth(0).click({ force: true });
    await expect(drawerBoxes.nth(0)).not.toBeChecked();
    await expect(page.locator("input.cm-task-checkbox").nth(0)).not.toBeChecked();
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("6. drop a partir de docs abre arquivo sem diálogo e descongela", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(status(page)).toHaveText("docs.md · Somente leitura");
    await installDropStub(page);
    await dropFile(page, "nota.md", "# Nota");
    await expect(status(page)).toHaveText("nota.md · Salvo");
    await expect(page.locator("#unsaved-dialog")).not.toHaveAttribute(
      "open",
      "",
    );
    await expect(page.locator(".cm-content")).toHaveAttribute(
      "contenteditable",
      "true",
    );
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" editado");
    await expect(status(page)).toHaveText("nota.md · Salvo");
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
