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

test("menções respeitam limite de 39 caracteres e preservam caminho de time", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const max = "a".repeat(39);
  const over = "a".repeat(40);
  await setDoc(page, `@${max} @${over} @org/team`);

  await expect(page.locator(".cm-mention")).toHaveText([`@${max}`, "@org/team"]);
  expect(await line(page, 0).textContent()).toContain(`@${over}`);
  expect(errors).toEqual([]);
});

test("escapes não transformam menções nem notas no editor", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "\\@user \\[^1] [^1] @user");

  await expect(page.locator(".cm-mention")).toHaveText(["@user"]);
  await expect(page.locator(".cm-footnote-ref")).toHaveText(["1"]);
  const text = await line(page, 0).textContent();
  expect(text).toContain("\\@user");
  expect(text).toContain("\\[^1]");
  expect(errors).toEqual([]);
});

test("menções e referências de issue renderizam fora de código e emails", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    "Oi @octocat e @org/team, veja #123 e #45. Email a@b.com e `@nao #9`.",
  );

  await expect(page.locator(".cm-mention")).toHaveText(["@octocat", "@org/team"]);
  await expect(page.locator(".cm-issue-ref")).toHaveText(["#123", "#45"]);
  expect(await line(page, 0).textContent()).toContain("a@b.com");
  await expect(page.locator(".cm-inline-code .cm-mention")).toHaveCount(0);
  await expect(page.locator(".cm-inline-code .cm-issue-ref")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("menções e refs em contextos protegidos ficam literais", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    "[@user #1](https://x.com/@a#2) https://x.com/#3 #123abc <!-- @x #9 -->",
  );

  await expect(page.locator(".cm-mention")).toHaveCount(0);
  await expect(page.locator(".cm-issue-ref")).toHaveCount(0);
  expect(await line(page, 0).textContent()).not.toContain("<!-- @x #9 -->");
  await page.keyboard.press("Control+A");
  const text = await line(page, 0).textContent();
  expect(text).toContain("<!-- @x #9 -->");
  expect(text).toContain("#123abc");
  expect(errors).toEqual([]);
});

test("selecionar texto revela menções e refs cruas", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "Oi @octocat #123");

  await page.keyboard.press("Control+A");
  await expect(page.locator(".cm-mention")).toHaveCount(0);
  await expect(page.locator(".cm-issue-ref")).toHaveCount(0);
  const text = await line(page, 0).textContent();
  expect(text).toContain("@octocat");
  expect(text).toContain("#123");

  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-mention")).toHaveCount(1);
  await expect(page.locator(".cm-mention")).toHaveText("@octocat");
  await expect(page.locator(".cm-issue-ref")).toHaveCount(1);
  await expect(page.locator(".cm-issue-ref")).toHaveText("#123");
  expect(errors).toEqual([]);
});

test("notas de rodapé locais renderizam refs, labels e definição", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc =
    "Texto[^1] e [^nota].\n\n[^1]: primeira nota\n[^nota]: segunda **forte**";
  await setDoc(page, doc);

  await expect(page.locator(".cm-footnote-ref")).toHaveText(["1", "nota"]);
  await expect(page.locator(".cm-footnote-label")).toHaveText(["1.", "nota."]);
  const defs = page.locator(".cm-line.cm-footnote-def");
  await expect(defs).toHaveCount(2);
  await expect(defs.nth(1).locator(".cm-strong")).toHaveText("forte");
  const rendered = await page.locator(".cm-line").allTextContents();
  expect(rendered.every((text) => !text.includes("[^"))).toBe(true);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${doc}\n\nfim`);
  expect(errors).toEqual([]);
});

test("tocar na definição revela a fonte crua e mantém refs", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = "[^1]: nota\n\nTexto[^1]\n\nfim";
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(page.locator(".cm-footnote-label")).toHaveText("1.");
  await expect(page.locator(".cm-line.cm-footnote-def")).toHaveCount(1);

  await page.keyboard.press("Control+Home");
  await expect(page.locator(".cm-footnote-label")).toHaveCount(0);
  await expect(page.locator(".cm-line.cm-footnote-def")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toContain("[^1]: nota");
  await expect(page.locator(".cm-line").nth(2).locator(".cm-footnote-ref")).toHaveText("1");

  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-footnote-label")).toHaveText("1.");
  expect(errors).toEqual([]);
});

test("notas em inline code ficam literais e tabelas renderizam refs, menções e issues", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "`[^1]` e [^1]");

  await expect(page.locator(".cm-footnote-ref")).toHaveCount(1);
  await expect(page.locator(".cm-footnote-ref")).toHaveText("1");
  expect(await page.locator(".cm-inline-code").textContent()).toBe("[^1]");

  await setDoc(page, ["| a[^1] |", "| --- |", "| @user #7 |"].join("\n"));
  const table = page.locator(".cm-table");
  await expect(table).toHaveCount(1);
  await expect(table.locator(".cm-footnote-ref")).toHaveText("1");
  await expect(table.locator(".cm-mention")).toHaveText("@user");
  await expect(table.locator(".cm-issue-ref")).toHaveText("#7");
  expect(errors).toEqual([]);
});

test("célula de tabela não transforma menção nem nota escapadas", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, ["| a |", "| --- |", "| \\@user \\[^1] @ok |"].join("\n"));

  const table = page.locator(".cm-table");
  await expect(table).toHaveCount(1);
  await expect(table.locator(".cm-mention")).toHaveText(["@ok"]);
  await expect(table.locator(".cm-footnote-ref")).toHaveCount(0);
  const cell = table.locator("tbody td").first();
  const text = await cell.textContent();
  expect(text).toContain("\\@user");
  expect(text).toContain("\\[^1]");
  expect(errors).toEqual([]);
});
