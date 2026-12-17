import { test, expect } from "@playwright/test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileUrl, openEditor, replaceDoc, readClipboard } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

const copyButton = (page) => page.locator("#copy");

test("página carrega em branco", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await expect(page.locator(".cm-content")).toBeVisible();
  await expect(page.locator(".cm-line")).toHaveCount(1);
  await expect(page.locator(".cm-line")).toHaveText("");
  await expect(page.getByRole("button", { name: "Copiar markdown" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("inserir markdown de issue e copiar com Ctrl+A/Ctrl+C preserva o texto", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = [
    "# Título da issue",
    "",
    "Parágrafo com **negrito** e _ênfase_.",
    "",
    "- [ ] tarefa um",
    "- [x] tarefa dois",
    "",
    "| coluna | valor |",
    "| --- | --- |",
    "| a | b |",
    "",
    "```js",
    "const x = 1;",
    "```",
  ].join("\n");
  await replaceDoc(page, text);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  expect(errors).toEqual([]);
});

test("seleção parcial copia apenas o texto selecionado", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "alpha beta gama");
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("alpha");
  expect(errors).toEqual([]);
});

test("botão copia o documento inteiro e alterna o rótulo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = "# Acentuação: ção\n\ncaracteres <>& especiais";
  await replaceDoc(page, text);
  const button = copyButton(page);
  await button.click();
  await expect(button).toHaveText("Copiado");
  await expect.poll(() => readClipboard(page)).toBe(text);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  expect(errors).toEqual([]);
});

test("falha ao copiar mostra erro e volta ao rótulo normal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await page.evaluate(() => {
    window.__copyLabels = [];
    const button = document.getElementById("copy");
    new MutationObserver(() => window.__copyLabels.push(button.textContent)).observe(button, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => Promise.reject(new Error("denied")),
      configurable: true,
    });
  });
  const button = copyButton(page);
  await button.click();
  await expect(button).toHaveText("Não foi possível copiar");
  expect(await page.evaluate(() => window.__copyLabels)).not.toContain("Copiado");
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  expect(errors).toEqual([]);
});

test("colar URL não reescreve o texto", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await page.evaluate(() => navigator.clipboard.writeText("https://auto.example"));
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+V");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("https://auto.example");
  expect(errors).toEqual([]);
});

test("documento vazio: botão copia string vazia", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await page.evaluate(() => navigator.clipboard.writeText("sentinel"));
  const button = copyButton(page);
  await button.click();
  await expect(button).toHaveText("Copiado");
  await expect.poll(() => readClipboard(page)).toBe("");
  expect(errors).toEqual([]);
});

test("colar com CRLF normaliza para LF", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await page.evaluate(() => navigator.clipboard.writeText("# a\r\n\r\nlinha"));
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+V");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("# a\n\nlinha");
  expect(errors).toEqual([]);
});

test("undo de digitação restaura o documento", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "abc");
  await page.waitForTimeout(600);
  await page.keyboard.insertText("d");
  await page.keyboard.press("Control+Z");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("abc");
  expect(errors).toEqual([]);
});

test("página carrega via HTTP", async ({ page }) => {
  const errors = collectErrors(page);
  const html = await readFile(new URL("../index.html", import.meta.url));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    await page.goto(`http://127.0.0.1:${port}/`);
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar markdown" })).toBeVisible();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  expect(errors).toEqual([]);
});
