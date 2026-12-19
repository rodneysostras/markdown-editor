import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, expect } from "@playwright/test";

const docUrl = pathToFileURL(path.resolve("dist/doc.html")).href;

const sectionIds = [
  "titulos",
  "formatacao-de-texto",
  "citacoes",
  "alertas",
  "codigo",
  "blocos-de-codigo",
  "cores",
  "links",
  "imagens",
  "listas",
  "listas-de-tarefas",
  "tabelas",
  "mencoes-e-referencias",
  "emojis",
  "html-inline",
  "comentarios-html",
  "notas-de-rodape",
  "mermaid",
  "escapes-e-quebras",
  "limitacoes",
];

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test("doc.html é guia estático offline com seções, exemplos e tema claro/escuro", async ({ page }) => {
  const errors = collectErrors(page);
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto(docUrl);

  for (const url of requests) {
    expect(url.startsWith("http:") || url.startsWith("https:")).toBe(false);
  }

  await expect(page).toHaveTitle(/Markdown/i);
  await expect(page.locator("header h1.site-title")).toHaveCount(1);
  expect(await page.locator("header h1.site-title").evaluate((el) => getComputedStyle(el).borderBottomStyle)).toBe("none");
  await expect(page.locator("nav.sidebar")).toBeVisible();
  for (const id of sectionIds) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }

  expect(await page.locator("nav.sidebar a").count()).toBeGreaterThanOrEqual(20);
  expect(await page.locator("pre code").count()).toBeGreaterThanOrEqual(15);

  const h1 = page.locator(".demo h1").first();
  await expect(h1).toBeVisible();
  const border = await h1.evaluate((el) => {
    const style = getComputedStyle(el);
    return { width: style.borderBottomWidth, style: style.borderBottomStyle };
  });
  expect(border).toEqual({ width: "1px", style: "solid" });

  for (const tag of ["strong", "em", "del", "sub", "sup", "ins"]) {
    await expect(page.locator(`.demo ${tag}`).first()).toBeVisible();
  }

  await expect(page.locator(".alert.alert-note")).toHaveCount(1);
  await expect(page.locator(".alert-tip")).toHaveCount(1);
  await expect(page.locator(".alert-important")).toHaveCount(1);
  await expect(page.locator(".alert-warning")).toHaveCount(1);
  await expect(page.locator(".alert-caution")).toHaveCount(1);

  const alertSyntax = (await page.locator("#alertas pre code").textContent()).trim();
  expect(alertSyntax.split(/\n\s*\n/)).toHaveLength(5);
  for (const type of ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]) {
    expect(alertSyntax).toMatch(new RegExp(`^> \\[!${type}\\]\\n> \\S`, "m"));
  }

  const swatches = page.locator(".swatch");
  expect(await swatches.count()).toBeGreaterThanOrEqual(3);
  expect(await swatches.first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    "rgb(9, 105, 218)",
  );

  expect(await page.locator(".demo ul li").count()).toBeGreaterThan(0);
  expect(await page.locator(".demo ol li").count()).toBeGreaterThan(0);

  const checkboxes = page.locator('.demo input[type="checkbox"]');
  expect(await checkboxes.count()).toBeGreaterThanOrEqual(2);
  expect(await checkboxes.evaluateAll((els) => els.some((el) => el.checked))).toBe(true);

  expect(await page.locator(".demo table th").count()).toBeGreaterThan(0);
  expect(await page.locator(".demo table td").count()).toBeGreaterThan(0);
  expect(await page.locator(".demo sup.footnote-ref").count()).toBeGreaterThan(0);
  expect(await page.locator(".demo .token").count()).toBeGreaterThan(0);

  const theme = () =>
    page.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      link: getComputedStyle(document.body).getPropertyValue("--md-link").trim(),
    }));
  const light = await theme();
  expect(light.link).toBe("#0969da");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const dark = await theme();
  expect(dark.background).not.toBe(light.background);
  expect(dark.link).not.toBe(light.link);

  expect(errors).toEqual([]);
});
