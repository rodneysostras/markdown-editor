import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

async function setDoc(page, doc) {
  await replaceDoc(page, doc + "\n\nfim");
  await page.keyboard.press("Control+End");
}

const doc = [
  "# Titulo",
  "",
  "## Sub",
  "",
  "### Terceiro",
  "",
  "**forte** e [link](https://ex.com) e `code`",
  "",
  "> cita",
  "",
  "| a | b |",
  "| --- | --- |",
  "| 1 | 2 |",
  "| 3 | 4 |",
  "",
  "- [ ] tarefa",
  "",
  "```js",
  "const x = 1;",
  "```",
  "",
  "---",
].join("\n");

function readInfo(page) {
  return page.evaluate(() => {
    const resolve = (name) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const style = (selector) => getComputedStyle(document.querySelector(selector));
    const h1 = style(".cm-h1");
    const h2 = style(".cm-h2");
    const link = style(".cm-link");
    const code = style(".cm-inline-code");
    const quote = style(".cm-line.cm-blockquote");
    const checkboxEl = document.querySelector("input.cm-task-checkbox");
    const checkbox = getComputedStyle(checkboxEl);
    return {
      tokens: {
        heading: resolve("--md-heading-border"),
        link: resolve("--md-link"),
        inlineBg: resolve("--md-inline-code-bg"),
        blockBg: resolve("--md-block-bg"),
        border: resolve("--md-border"),
        quote: resolve("--md-quote-fg"),
        headerBg: resolve("--md-table-header-bg"),
        stripeBg: resolve("--md-table-stripe-bg"),
        hr: resolve("--md-hr"),
        checkboxBorder: resolve("--md-checkbox-border"),
        checkboxBg: resolve("--md-checkbox-bg"),
        checkboxCheckedBg: resolve("--md-checkbox-checked-bg"),
      },
      h1Border: {
        width: h1.borderBottomWidth,
        style: h1.borderBottomStyle,
        color: h1.borderBottomColor,
      },
      h2Border: {
        width: h2.borderBottomWidth,
        style: h2.borderBottomStyle,
        color: h2.borderBottomColor,
      },
      h3Border: style(".cm-h3").borderBottomStyle,
      headingWeight: h1.fontWeight,
      strongWeight: style(".cm-strong").fontWeight,
      linkColor: link.color,
      linkDecoration: link.textDecorationLine,
      inlineCodeBg: code.backgroundColor,
      inlineCodeRadius: code.borderRadius,
      codeBlockBg: style("pre.cm-code-block").backgroundColor,
      quote: {
        width: quote.borderLeftWidth,
        color: quote.borderLeftColor,
        fg: quote.color,
      },
      table: {
        headBg: style(".cm-table th").backgroundColor,
        headWeight: style(".cm-table th").fontWeight,
        headAlign: style(".cm-table th").textAlign,
        cellBorder: style(".cm-table td").borderTopColor,
        firstRowBg: style(".cm-table tbody tr:nth-child(1) td").backgroundColor,
        stripeBg: style(".cm-table tbody tr:nth-child(2) td").backgroundColor,
      },
      hr: {
        height: style(".cm-hr").height,
        bg: style(".cm-hr").backgroundColor,
      },
      checkbox: {
        appearance: checkbox.appearance,
        width: checkbox.width,
        height: checkbox.height,
        radius: checkbox.borderRadius,
        borderColor: checkbox.borderTopColor,
        bg: checkbox.backgroundColor,
      },
      checkboxExpanded: {
        borderColor: checkbox.borderTopColor,
      },
    };
  });
}

test("tokens e componentes markdown seguem visual GitHub em claro e escuro", async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: "light" });
  await openEditor(page);
  await setDoc(page, doc);

  const info = await readInfo(page);
  expect(info.h1Border).toMatchObject({ width: "1px", style: "solid", color: info.tokens.heading });
  expect(info.h2Border).toMatchObject({ width: "1px", style: "solid", color: info.tokens.heading });
  expect(info.h3Border).toBe("none");
  expect(info.headingWeight).toBe("600");
  expect(info.strongWeight).toBe("600");
  expect(info.linkColor).toBe(info.tokens.link);
  expect(info.linkDecoration).toBe("none");
  expect(info.inlineCodeBg).toBe(info.tokens.inlineBg);
  expect(info.inlineCodeRadius).toBe("6px");
  expect(info.codeBlockBg).toBe(info.tokens.blockBg);
  expect(info.quote).toEqual({ width: "4px", color: info.tokens.border, fg: info.tokens.quote });
  expect(info.table).toEqual({
    headBg: info.tokens.headerBg,
    headWeight: "600",
    headAlign: "center",
    cellBorder: info.tokens.border,
    firstRowBg: "rgba(0, 0, 0, 0)",
    stripeBg: info.tokens.stripeBg,
  });
  expect(info.hr).toEqual({ height: "4px", bg: info.tokens.hr });
  expect(info.checkbox).toMatchObject({
    appearance: "none",
    width: "20px",
    height: "20px",
    radius: "4px",
    borderColor: info.tokens.checkboxBorder,
    bg: info.tokens.checkboxBg,
  });

  const box = page.locator("input.cm-task-checkbox");
  await box.click();
  await expect(box).toBeChecked();
  const checked = await box.evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, bgImage: style.backgroundImage };
  });
  expect(checked.bg).toBe(info.tokens.checkboxCheckedBg);
  expect(checked.bgImage.startsWith("url(")).toBe(true);
  await box.click();
  await expect(box).not.toBeChecked();

  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const dark = await readInfo(page);
  for (const key of ["heading", "link", "inlineBg", "blockBg", "border", "quote", "stripeBg", "hr"]) {
    expect(dark.tokens[key]).not.toBe(info.tokens[key]);
  }
  expect(dark.tokens.headerBg).toBe(info.tokens.headerBg);
  expect(dark.table).toEqual({
    headBg: dark.tokens.headerBg,
    headWeight: "600",
    headAlign: "center",
    cellBorder: dark.tokens.border,
    firstRowBg: "rgba(0, 0, 0, 0)",
    stripeBg: "rgb(21, 27, 35)",
  });
  expect(dark.h1Border.color).toBe(dark.tokens.heading);
  expect(dark.linkColor).toBe(dark.tokens.link);
  expect(dark.inlineCodeBg).toBe(dark.tokens.inlineBg);
  expect(dark.checkboxExpanded.borderColor).toBe(dark.tokens.checkboxBorder);
  expect(errors).toEqual([]);
});
