import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    errors.push(msg.text());
  });
  return errors;
}

async function selectedLine(page) {
  return page.evaluate(() => {
    const node = window.getSelection()?.anchorNode;
    const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return element?.closest?.(".cm-line")?.textContent ?? "";
  });
}

async function selectionInfo(page) {
  return page.evaluate(async () => {
    const { EditorView } = await import("https://esm.sh/@codemirror/view@6.44.3");
    const view = EditorView.findFromDOM(document.querySelector(".cm-editor"));
    const main = view.state.selection.main;
    const line = view.state.doc.lineAt(main.head);
    const coords = view.coordsAtPos(main.head);
    return { line: line.number, col: main.head - line.from, x: coords.left, y: (coords.top + coords.bottom) / 2 };
  });
}

async function wordPoint(page, word) {
  return page.evaluate((word) => {
    for (const el of document.querySelectorAll(".cm-line")) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const index = node.textContent.indexOf(word);
        if (index < 0) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const box = range.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }
    }
    throw new Error("word not found: " + word);
  }, word);
}

async function clickLine(page, text) {
  const line = page.locator(".cm-line", { hasText: text }).first();
  const box = await line.boundingBox();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2);
}

const BLOCK_DOC = [
  "# Inicio",
  "",
  "```js",
  "const a = 1;",
  "const b = 2;",
  "```",
  "",
  "| A | B |",
  "| --- | --- |",
  "| x | y |",
  "",
  "```js",
  "const c = 3;",
  "```",
  "",
  "## Alvo do clique",
  "",
  "Paragrafo seguinte.",
].join("\n");

test("1. clique acerta a linha abaixo de vários blocos recolhidos (código e tabela)", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, BLOCK_DOC);
  await page.keyboard.press("Control+Home");
  await expect(page.locator(".cm-code-block")).toHaveCount(2);
  await expect(page.locator(".cm-table-wrap")).toHaveCount(1);

  await clickLine(page, "Alvo do clique");
  await expect.poll(() => selectedLine(page)).toContain("Alvo do clique");

  await clickLine(page, "Paragrafo seguinte");
  await expect.poll(() => selectedLine(page)).toContain("Paragrafo seguinte");
  expect(errors).toEqual([]);
});

test("2. setas descem e sobem alcançando o título logo após blocos recolhidos", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, BLOCK_DOC);
  await page.keyboard.press("Control+Home");
  await expect(page.locator(".cm-code-block")).toHaveCount(2);

  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
  await expect.poll(() => selectedLine(page)).toContain("Alvo do clique");

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => selectedLine(page)).toContain("Paragrafo seguinte");

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => selectedLine(page)).toContain("Alvo do clique");
  expect(errors).toEqual([]);
});

test("3. clique acerta o título depois de dois diagramas Mermaid recolhidos", async ({ page }) => {
  const errors = collectErrors(page);
  await page.route("**/mermaid@13.0.0/dist/mermaid.esm.min.mjs", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: "export default { initialize() {}, async render() { return '<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"100\" height=\"40\"><rect width=\"100\" height=\"40\"/></svg>'; } };",
    }),
  );
  await openEditor(page);
  await replaceDoc(
    page,
    [
      "```mermaid",
      "graph TD",
      "A-->B",
      "```",
      "",
      "```mermaid",
      "graph LR",
      "C-->D",
      "```",
      "",
      "## Alvo mermaid",
      "",
      "Paragrafo final.",
    ].join("\n"),
  );
  await expect(page.locator(".cm-mermaid-block svg")).toHaveCount(2);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  await clickLine(page, "Alvo mermaid");
  await expect.poll(() => selectedLine(page)).toContain("Alvo mermaid");
  expect(errors).toEqual([]);
});

const LINK_DOC = [
  "Texto antes do link [site](https://example.com) texto depois do link para completar a linha com mais palavras aqui.",
  "",
  "Paragrafo primeiro alvo no meio.",
  "",
  "- Item segundo alvo no meio.",
].join("\n");

test("4. clique em link não reflui o parágrafo e mantém o cursor no ponto clicado", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, LINK_DOC);
  const firstLine = page.locator(".cm-line").first();
  const initialBox = await firstLine.boundingBox();
  expect(Math.round(initialBox.height)).toBe(26);

  let point = await wordPoint(page, "site");
  await page.mouse.click(point.x, point.y);
  let selection = await selectionInfo(page);
  expect(selection.line).toBe(1);
  expect(Math.abs(selection.x - point.x)).toBeLessThanOrEqual(8);
  expect((await firstLine.boundingBox()).height).toBeCloseTo(initialBox.height, 0);
  await expect(firstLine).not.toContainText("https://example.com");

  point = await wordPoint(page, "depois");
  await page.mouse.click(point.x, point.y);
  selection = await selectionInfo(page);
  expect(selection.line).toBe(1);
  expect(Math.abs(selection.x - point.x)).toBeLessThanOrEqual(8);
  expect((await firstLine.boundingBox()).height).toBeCloseTo(initialBox.height, 0);
  expect(errors).toEqual([]);
});

test("5. clique após foco por ponteiro acerta parágrafo e item de lista", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, LINK_DOC);

  let point = await wordPoint(page, "site");
  await page.mouse.click(point.x, point.y);
  await page.locator("#copy").focus();
  point = await wordPoint(page, "primeiro");
  await page.mouse.click(point.x, point.y);
  let selection = await selectionInfo(page);
  expect(selection.line).toBe(3);
  expect(Math.abs(selection.x - point.x)).toBeLessThanOrEqual(8);
  expect(Math.abs(selection.y - point.y)).toBeLessThanOrEqual(3);

  point = await wordPoint(page, "site");
  await page.mouse.click(point.x, point.y);
  await page.locator("#copy").focus();
  point = await wordPoint(page, "segundo");
  await page.mouse.click(point.x, point.y);
  selection = await selectionInfo(page);
  expect(selection.line).toBe(5);
  expect(Math.abs(selection.x - point.x)).toBeLessThanOrEqual(8);
  expect(Math.abs(selection.y - point.y)).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});

test("6. teclado volta a atualizar o preview congelado pelo clique", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, LINK_DOC);
  const firstLine = page.locator(".cm-line").first();

  const point = await wordPoint(page, "site");
  await page.mouse.click(point.x, point.y);
  await expect(firstLine).not.toContainText("https://example.com");
  expect(Math.round((await firstLine.boundingBox()).height)).toBe(26);

  await page.keyboard.press("ArrowRight");
  await expect(firstLine).toContainText("https://example.com");
  expect((await firstLine.boundingBox()).height).toBeGreaterThan(40);
  expect(errors).toEqual([]);
});
