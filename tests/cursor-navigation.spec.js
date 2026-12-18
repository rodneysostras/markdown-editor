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
