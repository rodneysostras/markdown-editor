import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { readClipboard, routeUrl, stubMermaid } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test.use({ viewport: { width: 1280, height: 12000 } });

const SECTION_TITLES = [
  "Títulos",
  "Formatação de texto",
  "Citações",
  "Alertas",
  "Código",
  "Cores",
  "Links",
  "Imagens",
  "Listas",
  "Listas de tarefas",
  "Tabelas",
  "Menções e referências",
  "Emojis",
  "HTML inline",
  "Comentários HTML",
  "Notas de rodapé",
  "Mermaid",
  "Escapes e quebras de linha",
  "Limitações",
];

const VISIBLE_SELECTORS = [
  ".cm-strong",
  ".cm-em",
  ".cm-strike",
  ".cm-html-sub",
  ".cm-html-sup",
  ".cm-html-ins",
  ".cm-bullet",
  ".cm-list-depth-2",
  ".cm-table",
  ".cm-color-code",
  ".cm-emoji",
  ".cm-mention",
  ".cm-issue-ref",
  ".cm-footnote-ref",
  ".cm-footnote-label",
  "pre.cm-code-block",
  ".cm-mermaid-block svg",
  "sup.cm-footnote-ref",
];

test("1. guia completo renderiza todas as seções e exemplos do markdown embutido", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const source = (await readFile("src/domains/docs/guide.md", "utf8")).replace(
    /\r\n?/g,
    "\n",
  );
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.goto(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    const headingTexts = await page
      .locator("#outline .outline-item")
      .allTextContents();
    for (const title of SECTION_TITLES) {
      expect(headingTexts).toContain(title);
    }
    for (const sel of VISIBLE_SELECTORS) {
      await expect(page.locator(sel).first()).toBeVisible();
    }
    await expect(page.locator(".cm-alert-title")).toHaveCount(5);
    await expect(page.locator(".cm-table")).toHaveCount(1);
    await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
    await expect(page.locator("input.cm-task-checkbox").nth(1)).toBeChecked();
    for (const box of await page.locator("input.cm-task-checkbox").all()) {
      expect(await box.isDisabled()).toBe(true);
    }
    expect(
      await page
        .locator(".cm-color-swatch")
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgb(9, 105, 218)");
    const renderedLines = (await page.locator(".cm-line").allTextContents()).join(
      "\n",
    );
    expect(renderedLines).not.toContain("# Títulos");
    expect(renderedLines).not.toContain("[!NOTE]");
    expect(renderedLines).not.toContain("**negrito**");
    expect(renderedLines).toContain(
      "Fora da whitelist permanece literal: <b>negrito</b>",
    );
    await expect(page.locator(".cm-content b")).toHaveCount(0);
    await page.locator("#copy").click();
    await expect(page.locator("#copy")).toHaveText("Copiado");
    expect(await readClipboard(page)).toBe(source);
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("2. build não gera mais dist/doc.html", () => {
  expect(existsSync(path.resolve("dist/doc.html"))).toBe(false);
});
