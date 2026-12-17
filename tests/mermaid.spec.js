import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, readClipboard } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

const MERMAID_URL_PATTERN = "**/mermaid@13.0.0/dist/mermaid.esm.min.mjs";

const STUB_MODULE = `
window.__mermaid = { init: [], calls: [] };
let currentTheme = null;
export default {
  initialize(cfg) {
    window.__mermaid.init.push(cfg);
    currentTheme = cfg.theme;
  },
  async render(id, code) {
    window.__mermaid.calls.push({ id, code, theme: currentTheme });
    if (code.includes("SLOW")) await new Promise((resolve) => setTimeout(resolve, 600));
    if (code.includes("FAIL")) throw new Error("bad diagram");
    const esc = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return '<svg xmlns="http://www.w3.org/2000/svg" data-mermaid-id="' + id + '"><text>' + esc + "</text></svg>";
  },
};
`;

async function stubMermaid(page, body = STUB_MODULE) {
  await page.route(MERMAID_URL_PATTERN, (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );
}

const mermaidBlocks = (page) => page.locator(".cm-mermaid-block");
const mermaidSvgs = (page) => page.locator(".cm-mermaid-block svg");

async function copyViaButton(page) {
  const button = page.locator("#copy");
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  await button.click();
  await expect(button).toHaveText("Copiado");
  const text = await readClipboard(page);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  return text;
}

const mermaidDoc = ["```mermaid", "graph TD", "  A-->B", "```", "", "fim"].join("\n");

test("1. render básico via stub, init/segurança e isolamento", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await stubMermaid(page);
  await openEditor(page);
  const doc = [
    "```mermaid",
    "graph TD",
    "  A-->B",
    "```",
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);
  await expect(mermaidSvgs(page).locator("text")).toContainText("A-->B");
  await expect(mermaidBlocks(page).locator("pre.cm-code-block")).toHaveCount(0);

  const codePre = page.locator("pre.cm-code-block");
  await expect(codePre).toHaveCount(1);
  await expect(codePre.locator(".cm-code-lang")).toHaveText("js");
  await expect(codePre.locator("code")).toHaveText("const x = 1;");
  await expect(mermaidBlocks(page).locator("pre.cm-code-block")).toHaveCount(0);

  const state = await page.evaluate(() => window.__mermaid);
  expect(state.calls).toHaveLength(1);
  expect(state.calls[0].code).toContain("graph TD");
  expect(state.calls[0].code).toContain("A-->B");
  expect(state.calls[0].id).toMatch(/^cm-mermaid-\d+$/);
  expect(state.init).toEqual([
    { startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: "default" },
  ]);

  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("2. clique revela fonte, sair re-renderiza e cópia exata", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page);
  await openEditor(page);
  await replaceDoc(page, mermaidDoc);
  await page.keyboard.press("Control+End");

  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);

  await mermaidBlocks(page).click();
  await expect(mermaidBlocks(page)).toHaveCount(0);
  const revealed = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(revealed).toContain("```mermaid");
  expect(revealed).toContain("graph TD");
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest(".cm-editor"))),
  ).toBe(true);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(mermaidDoc);

  await page.keyboard.press("Control+End");
  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);
  const calls = await page.evaluate(() => window.__mermaid.calls.length);
  expect(calls).toBeGreaterThanOrEqual(2);

  expect(await copyViaButton(page)).toBe(mermaidDoc);
  expect(errors).toEqual([]);
});

test("3. sintaxe inválida cai no fallback literal sem erros", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page);
  await openEditor(page);
  const doc = ["```mermaid", "FAIL diagrama", "```", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  const fallback = page.locator(".cm-mermaid-block.cm-mermaid-fallback");
  await expect(fallback).toBeVisible();
  await expect(fallback.locator("pre.cm-code-block")).toHaveCount(1);
  await expect(fallback.locator(".cm-code-lang")).toHaveText("mermaid");
  await expect(fallback.locator("pre.cm-code-block code")).toHaveText("FAIL diagrama");
  await expect(fallback.locator("svg")).toHaveCount(0);

  await fallback.click();
  await expect(mermaidBlocks(page)).toHaveCount(0);
  const revealed = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(revealed).toContain("```mermaid");
  expect(revealed).toContain("FAIL diagrama");

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("4. falha no import do módulo cai no fallback literal", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page, 'throw new Error("offline");');
  await openEditor(page);
  await replaceDoc(page, mermaidDoc);
  await page.keyboard.press("Control+End");

  const fallback = page.locator(".cm-mermaid-block.cm-mermaid-fallback");
  await expect(fallback).toBeVisible();
  await expect(fallback.locator("pre.cm-code-block")).toHaveCount(1);
  await expect(fallback.locator(".cm-code-lang")).toHaveText("mermaid");
  await expect(fallback.locator("pre.cm-code-block code")).toContainText("A-->B");
  await expect(mermaidSvgs(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("5. tema dark inicial e troca ao vivo re-renderiza", async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await stubMermaid(page);
  await openEditor(page);
  await replaceDoc(page, mermaidDoc);
  await page.keyboard.press("Control+End");

  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);
  let state = await page.evaluate(() => window.__mermaid);
  expect(state.init[0].theme).toBe("dark");
  expect(state.calls[0].theme).toBe("dark");

  await page.emulateMedia({ colorScheme: "light" });
  await expect
    .poll(() => page.evaluate(() => window.__mermaid.calls.some((call) => call.theme === "default")))
    .toBe(true);
  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);
  state = await page.evaluate(() => window.__mermaid);
  expect(state.init.map((cfg) => cfg.theme)).toEqual(["dark", "default"]);
  expect(state.calls[state.calls.length - 1].theme).toBe("default");
  await expect(mermaidSvgs(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("6. foco/ativo mostra fonte crua e blur renderiza", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page);
  await openEditor(page);
  await replaceDoc(page, mermaidDoc);
  await page.keyboard.press("Control+End");
  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);

  await page.keyboard.press("Control+Home");
  await expect(mermaidBlocks(page)).toHaveCount(0);
  const lines = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(lines).toContain("```mermaid");

  const outlineToggle = page.getByRole("button", { name: "Índice" });
  await outlineToggle.click();
  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);

  await outlineToggle.click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await expect(mermaidBlocks(page)).toHaveCount(0);
  expect((await page.locator(".cm-line").allTextContents()).join("\n")).toContain("```mermaid");

  await page.keyboard.press("Control+End");
  await expect.poll(() => mermaidSvgs(page).count()).toBe(1);
  expect(errors).toEqual([]);
});

test("7. múltiplos diagramas, edição e resultado lento obsoleto", async ({ page }) => {
  const errors = collectErrors(page);
  await stubMermaid(page);
  await openEditor(page);
  const docTwo = [
    "```mermaid",
    "graph TD",
    "  A-->B",
    "```",
    "",
    "```mermaid",
    "graph LR",
    "  X-->Y",
    "```",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, docTwo);
  await page.keyboard.press("Control+End");

  await expect.poll(() => mermaidSvgs(page).count()).toBe(2);
  const texts = await mermaidSvgs(page).allTextContents();
  expect(texts.join("\n")).toContain("A-->B");
  expect(texts.join("\n")).toContain("X-->Y");

  const docSlow = ["```mermaid", "SLOW_OLD", "```", "", "fim"].join("\n");
  const docNew = ["```mermaid", "graph TD", "  NOVO", "```", "", "fim"].join("\n");
  await replaceDoc(page, docSlow);
  await page.keyboard.press("Control+End");
  await expect
    .poll(() => page.evaluate(() => window.__mermaid.calls.some((call) => call.code.includes("SLOW_OLD"))))
    .toBe(true);

  await replaceDoc(page, docNew);
  await page.keyboard.press("Control+End");
  await expect
    .poll(() => page.evaluate(() => window.__mermaid.calls.some((call) => call.code.includes("NOVO"))))
    .toBe(true);

  await page.waitForTimeout(900);
  await expect(mermaidSvgs(page)).toHaveCount(1);
  const finalText = await mermaidSvgs(page).textContent();
  expect(finalText).toContain("NOVO");
  expect(finalText).not.toContain("SLOW_OLD");

  const calls = await page.evaluate(() => window.__mermaid.calls.map((call) => call.code));
  expect(calls.some((code) => code.includes("SLOW_OLD"))).toBe(true);
  expect(calls.some((code) => code.includes("NOVO"))).toBe(true);

  expect(await copyViaButton(page)).toBe(docNew);
  expect(errors).toEqual([]);
});

test("8. smoke real com Mermaid da CDN renderiza fluxograma", async ({ page }) => {
  test.setTimeout(60000);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  const doc = ["```mermaid", "graph TD", "  A[Inicio] --> B[Fim]", "```", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect.poll(() => mermaidSvgs(page).count(), { timeout: 30000 }).toBe(1);
  const svgText = await mermaidSvgs(page).textContent();
  expect(svgText).toContain("Inicio");
  expect(svgText).toContain("Fim");

  await mermaidBlocks(page).click();
  await expect(mermaidBlocks(page)).toHaveCount(0);
  const revealed = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(revealed).toContain("```mermaid");

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("9. sem bloco mermaid não baixa o CDN", async ({ page }) => {
  const errors = collectErrors(page);
  let mermaidRequests = 0;
  await page.route(/mermaid@13\.0\.0\/dist\/mermaid\.esm\.min\.mjs/, async (route) => {
    mermaidRequests++;
    await route.abort();
  });
  await openEditor(page);
  const doc = ["```js", "const x = 1;", "```", "", "texto comum", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(page.locator("pre.cm-code-block code")).toHaveText("const x = 1;");
  await expect(page.locator("pre.cm-code-block .cm-code-lang")).toHaveText("js");
  await page.waitForTimeout(250);

  expect(await page.locator(".cm-mermaid-block").count()).toBe(0);
  expect(mermaidRequests).toBe(0);
  expect(await page.evaluate(() => typeof window.__mermaid)).toBe("undefined");
  expect(errors).toEqual([]);
});
