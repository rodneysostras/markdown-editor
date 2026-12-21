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

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function stubImage(page) {
  await page.route("**/x.png", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG_1X1 }));
}

async function setDoc(page, doc) {
  await replaceDoc(page, doc + "\n\nfim");
  await page.keyboard.press("Control+End");
}

const line = (page, i) => page.locator(".cm-line").nth(i);

test("tabela renderiza header e corpo sem pipes nas linhas", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "| a | b |\n| --- | --- |\n| 1 | 2 |");

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  await expect(table.locator("thead tr th")).toHaveText(["a", "b"]);
  await expect(table.locator("tbody tr td")).toHaveText(["1", "2"]);
  const rendered = await page.locator(".cm-line").allTextContents();
  expect(rendered.every((text) => !text.includes("|"))).toBe(true);
  expect(errors).toEqual([]);
});

test("células renderizam inline markdown sem links navegáveis", async ({ page }) => {
  const errors = collectErrors(page);
  await stubImage(page);
  await openEditor(page);
  await setDoc(
    page,
    [
      "| **forte** | `codigo` | [link](https://x.com) |",
      "| --- | --- | --- |",
      "| ![alt](x.png) | texto | https://ex.com |",
    ].join("\n"),
  );

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  const th = table.locator("thead th");
  await expect(th.nth(0).locator("strong")).toHaveText("forte");
  await expect(th.nth(1).locator("code")).toHaveText("codigo");
  await expect(th.nth(2).locator(".cm-link")).toHaveText("link");
  await expect(th.nth(2).locator(".cm-link")).not.toHaveAttribute("href", /.+/);
  await expect(th.nth(2).locator("a")).toHaveCount(0);

  const td = table.locator("tbody td");
  const image = td.nth(0).locator("img.cm-image");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("alt", "alt");
  await expect(td.nth(2).locator(".cm-link")).toHaveText("https://ex.com");
  expect(errors).toEqual([]);
});

test("alinhamento de colunas aplica textAlign em td e header fica centralizado", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |");

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  const expected = ["left", "center", "right"];
  for (let i = 0; i < 3; i++) {
    const th = table.locator("thead th").nth(i);
    const td = table.locator("tbody td").nth(i);
    expect(await th.evaluate((el) => getComputedStyle(el).textAlign)).toBe("center");
    expect(await th.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
    expect(await th.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    expect(await td.evaluate((el) => el.style.textAlign)).toBe(expected[i]);
  }
  expect(errors).toEqual([]);
});

test("clicar na tabela revela a fonte inteira e mover para fim renderiza de novo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "| a | b |\n| --- | --- |\n| 1 | 2 |";
  await setDoc(page, doc);

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  await table.click();
  await expect(page.locator("table.cm-table")).toHaveCount(0);

  const lines = await page.locator(".cm-line").allTextContents();
  for (const source of doc.split("\n")) {
    expect(lines).toContain(source);
  }
  const activeLine = await page.evaluate(() => {
    const selection = window.getSelection();
    const node = selection && selection.anchorNode;
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return el ? el.closest(".cm-line")?.textContent ?? null : null;
  });
  expect(doc.split("\n")).toContain(activeLine);

  await page.keyboard.press("Control+End");
  await expect(page.locator("table.cm-table")).toHaveCount(1);
  expect(await line(page, 0).textContent()).not.toContain("| a |");
  expect(errors).toEqual([]);
});

test("tabela malformada sem delimitador permanece literal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "| a | b |\n| 1 | 2 |");

  await expect(page.locator("table.cm-table")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toBe("| a | b |");
  expect(await line(page, 1).textContent()).toBe("| 1 | 2 |");
  expect(errors).toEqual([]);
});

test("HTML em célula fica texto literal sem injetar elementos", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "| a | b |\n| --- | --- |\n| <b>x</b> | <img src=x onerror=alert(1)> |";
  await setDoc(page, doc);

  const table = page.locator("table.cm-table");
  await expect(table).toHaveCount(1);
  const td = table.locator("tbody td");
  await expect(td).toHaveCount(2);
  expect(await td.nth(0).textContent()).toBe("<b>x</b>");
  expect(await td.nth(1).textContent()).toBe("<img src=x onerror=alert(1)>");
  await expect(table.locator("b")).toHaveCount(0);
  await expect(table.locator("img")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("copiar após render com tabela e outros blocos devolve a fonte original", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = [
    "# Titulo",
    "",
    "Parágrafo com **forte** e `codigo`",
    "",
    "- [ ] tarefa",
    "- [x] feita",
    "",
    "> cita",
    "",
    "| coluna | valor |",
    "| :--- | ---: |",
    "| a | **b** |",
    "| c | |",
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    "---",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, text);
  await page.keyboard.press("Control+End");

  await expect(page.locator("table.cm-table")).toHaveCount(1);
  await expect(page.locator("pre.cm-code-block")).toHaveCount(1);
  await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
  await expect(page.locator(".cm-hr")).toHaveCount(1);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  expect(errors).toEqual([]);
});
