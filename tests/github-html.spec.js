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

const line = (page, i) => page.locator(".cm-line").nth(i);

async function setDoc(page, doc) {
  await replaceDoc(page, doc + "\n\nfim");
  await page.keyboard.press("Control+End");
}

test("HTML whitelist renderiza tags seguras e mantém o resto literal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc =
    "H<sub>2</sub>O x<sup>2</sup> <ins>novo</ins> a<br>b <b>cru</b> <script>alert(1)</script> <img src=x onerror=alert(1)>";
  await setDoc(page, doc);

  await expect(line(page, 0).locator(".cm-html-sub")).toHaveText("2");
  await expect(line(page, 0).locator(".cm-html-sup")).toHaveText("2");
  await expect(line(page, 0).locator(".cm-html-ins")).toHaveText("novo");
  await expect(line(page, 0).locator("br")).toHaveCount(1);
  expect(await line(page, 0).textContent()).not.toContain("<sub>");
  expect(await line(page, 0).textContent()).not.toContain("<sup>");
  expect(await line(page, 0).textContent()).not.toContain("<ins>");
  await expect(line(page, 0).locator("b")).toHaveCount(0);
  await expect(line(page, 0).locator("script")).toHaveCount(0);
  await expect(line(page, 0).locator("img:not(.cm-widgetBuffer)")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("<b>cru</b>");
  expect(await line(page, 0).textContent()).toContain(
    "<script>alert(1)</script>",
  );
  expect(await line(page, 0).textContent()).toContain(
    "<img src=x onerror=alert(1)>",
  );

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${doc}\n\nfim`);
  expect(errors).toEqual([]);
});

test("seleção ativa revela o HTML inline cru", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "H<sub>2</sub>O");
  await page.keyboard.press("Control+A");
  await expect(page.locator(".cm-html-sub")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("<sub>2</sub>");

  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-html-sub")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("HTML malformado, não whitelist e variantes de br", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "<sub>aberto <span>x</span> a<br>b<br/>c<br />d");

  const text = await line(page, 0).textContent();
  expect(text).toContain("<sub>aberto");
  expect(text).toContain("<span>x</span>");
  await expect(line(page, 0).locator("sub")).toHaveCount(0);
  await expect(line(page, 0).locator("span")).toHaveCount(0);
  await expect(line(page, 0).locator("br")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("comentários HTML ficam ocultos e revelam no toque", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "antes <!-- oculto --> depois\n\n<!-- bloco\noculto -->\n\nfim";
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(page.locator(".cm-line.cm-comment-hidden")).toHaveCount(2);
  const visible = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(visible).not.toContain("oculto");
  expect(visible).not.toContain("<!");
  const first = await line(page, 0).textContent();
  expect(first).toContain("antes");
  expect(first).toContain("depois");

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(doc);
  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-line.cm-comment-hidden")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("comentário revela no início do documento e fica literal em fence", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "<!-- oculto -->\n\nfim");
  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-comment-hidden")).toHaveCount(1);

  await page.keyboard.press("Control+Home");
  await expect(page.locator(".cm-comment-hidden")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("<!-- oculto -->");

  await setDoc(page, "```\n<!-- x -->\n```");
  await expect(page.locator("pre.cm-code-block")).toHaveCount(1);
  expect(await page.locator("pre.cm-code-block").textContent()).toContain(
    "<!-- x -->",
  );
  await expect(page.locator(".cm-comment-hidden")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("células de tabela aplicam o whitelist de HTML", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    [
      "| a <sub>1</sub> <br> b | <b>x</b> | <script>alert(1)</script> |",
      "| --- | --- | --- |",
      "| ok | ok | ok |",
    ].join("\n"),
  );

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  const th = table.locator("thead th");
  await expect(th.nth(0).locator("sub")).toHaveText("1");
  await expect(th.nth(0).locator("br")).toHaveCount(1);
  const firstText = await th.nth(0).textContent();
  expect(firstText).not.toContain("<sub>");
  expect(firstText).not.toContain("</sub>");
  expect(firstText).not.toContain("<br>");
  expect(await th.nth(1).textContent()).toBe("<b>x</b>");
  await expect(th.nth(1).locator("b")).toHaveCount(0);
  expect(await th.nth(2).textContent()).toBe("<script>alert(1)</script>");
  await expect(th.nth(2).locator("script")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("comentário em bloco preserva texto visível na mesma linha", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "<!-- note --> texto visível";
  await setDoc(page, doc);

  await expect(page.locator(".cm-comment-hidden")).toHaveCount(0);
  const text = await line(page, 0).textContent();
  expect(text).toContain("texto visível");
  expect(text).not.toContain("note");
  expect(text).not.toContain("<!--");

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${doc}\n\nfim`);
  await page.keyboard.press("Control+End");
  expect(await line(page, 0).textContent()).toContain("texto visível");
  expect(errors).toEqual([]);
});

test("células de tabela ocultam comentários HTML", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    ["| a <!-- c --> b | x |", "| --- | --- |", "| ok | ok |"].join("\n"),
  );

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  const cell = table.locator("thead th").nth(0);
  expect(await cell.textContent()).toBe("a  b");
  expect(await cell.textContent()).not.toContain("<!--");
  await expect(cell.locator("b")).toHaveCount(0);
  expect(errors).toEqual([]);
});
