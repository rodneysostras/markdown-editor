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

test("inline code com cor válida vira swatch e inválida permanece código", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "`#0969DA` `rgb(9, 105, 218)` `hsl(212, 92%, 45%)` `#12` ` #fff `";
  await setDoc(page, doc);

  const colorCodes = page.locator(".cm-color-code");
  await expect(colorCodes).toHaveCount(3);
  expect(await colorCodes.allTextContents()).toEqual([
    "#0969DA",
    "rgb(9, 105, 218)",
    "hsl(212, 92%, 45%)",
  ]);

  const swatches = page.locator(".cm-color-swatch");
  await expect(swatches).toHaveCount(3);
  const bg = (locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(swatches.nth(0))).toBe("rgb(9, 105, 218)");
  expect(await bg(swatches.nth(1))).toBe("rgb(9, 105, 218)");
  const probe = await page.evaluate(() => {
    const div = document.createElement("div");
    div.style.backgroundColor = "hsl(212, 92%, 45%)";
    document.body.appendChild(div);
    const color = getComputedStyle(div).backgroundColor;
    div.remove();
    return color;
  });
  expect(await bg(swatches.nth(2))).toBe(probe);

  const plain = page.locator(".cm-inline-code:not(.cm-color-code)");
  await expect(plain).toHaveCount(2);
  await expect(plain.locator(".cm-color-swatch")).toHaveCount(0);
  expect(await plain.allTextContents()).toEqual(["#12", " #fff "]);

  await page.keyboard.press("Control+A");
  await expect(page.locator(".cm-color-code")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("`#0969DA`");
  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-color-code")).toHaveCount(3);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${doc}\n\nfim`);
  expect(errors).toEqual([]);
});

test("emojis conhecidos renderizam glifo e desconhecido permanece literal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, ":smile: :+1: :shipit: :unknown:");

  const emojis = page.locator(".cm-emoji");
  await expect(emojis).toHaveCount(3);
  expect(await emojis.allTextContents()).toEqual(["😄", "👍", "🐿️"]);
  const text = await line(page, 0).textContent();
  expect(text).toContain(":unknown:");
  expect(text).not.toContain(":smile:");

  await page.keyboard.press("Control+A");
  await expect(page.locator(".cm-emoji")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain(":smile:");
  expect(await line(page, 0).textContent()).toContain(":+1:");
  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-emoji")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("células de tabela renderizam swatch e emoji", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    ["| `#0969DA` | :+1: |", "| --- | --- |", "| ok | :unknown: |"].join("\n"),
  );

  const table = page.locator(".cm-table");
  await expect(table).toHaveCount(1);
  const colorCode = table.locator(".cm-color-code");
  await expect(colorCode).toHaveCount(1);
  await expect(colorCode).toHaveText("#0969DA");
  const swatch = colorCode.locator(".cm-color-swatch");
  await expect(swatch).toHaveCount(1);
  expect(
    await swatch.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe("rgb(9, 105, 218)");
  await expect(table.locator(".cm-emoji")).toHaveText("👍");
  await expect(table.locator("tbody td").nth(1)).toHaveText(":unknown:");
  expect(errors).toEqual([]);
});

test("code inline multilinha não vira swatch", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "`rgb(\n1, 2, 3)`";
  await setDoc(page, doc);

  await expect(page.locator(".cm-color-code")).toHaveCount(0);
  await expect(page.locator(".cm-color-swatch")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("rgb(");
  expect(await line(page, 1).textContent()).toContain("1, 2, 3)");
  expect(errors).toEqual([]);
});

test("validação de faixas RGB/HSL e forma sem espaços", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc =
    "`rgb(256,0,0)` `hsl(361,50%,50%)` `hsl(0,101%,0%)` `rgb(9,105,218)`";
  await setDoc(page, doc);

  const codes = page.locator(".cm-color-code");
  await expect(codes).toHaveCount(1);
  expect(await codes.allTextContents()).toEqual(["rgb(9,105,218)"]);
  expect(
    await page
      .locator(".cm-color-swatch")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe("rgb(9, 105, 218)");
  const plain = page.locator(".cm-inline-code:not(.cm-color-code)");
  await expect(plain).toHaveCount(3);
  expect(await plain.allTextContents()).toEqual([
    "rgb(256,0,0)",
    "hsl(361,50%,50%)",
    "hsl(0,101%,0%)",
  ]);
  expect(errors).toEqual([]);
});
