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
const title = (page) => page.locator(".cm-alert-title");
const toggleOutline = (page) => page.getByRole("button", { name: "Índice" });

async function copyViaButton(page) {
  const button = page.locator("#copy");
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  await button.click();
  await expect(button).toHaveText("Copiado");
  const text = await readClipboard(page);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  return text;
}

const docFiveTypes = [
  "> [!NOTE]",
  "> nota",
  "",
  "> [!TIP]",
  "> dica",
  "",
  "> [!IMPORTANT]",
  "> importante",
  "",
  "> [!WARNING]",
  "> aviso",
  "",
  "> [!CAUTION]",
  "> cuidado",
  "",
  "fim",
].join("\n");

test("1. cinco tipos renderizam com classes, títulos, ícones e cores", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, docFiveTypes);
  await page.keyboard.press("Control+End");

  const info = await page.evaluate(() => {
    const resolveVar = (name) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const alertType = (el) => {
      const prefix = "cm-alert-";
      const found = [...el.classList].find(
        (c) => c.startsWith(prefix) && /^(note|tip|important|warning|caution)$/.test(c.slice(prefix.length)),
      );
      return found ? found.slice(prefix.length) : null;
    };
    const headers = [...document.querySelectorAll(".cm-line.cm-alert.cm-alert-header")];
    return {
      renderedLines: [...document.querySelectorAll(".cm-line")].map((el) => el.textContent),
      headers: headers.map((el) => {
        const titleEl = el.querySelector(".cm-alert-title");
        const icon = titleEl ? titleEl.querySelector("svg.cm-alert-icon") : null;
        const style = getComputedStyle(el);
        const type = alertType(el);
        return {
          type,
          title: titleEl ? titleEl.textContent : null,
          titleColor: titleEl ? getComputedStyle(titleEl).color : null,
          icon: icon
            ? {
                width: icon.getAttribute("width"),
                height: icon.getAttribute("height"),
                viewBox: icon.getAttribute("viewBox"),
                ariaHidden: icon.getAttribute("aria-hidden"),
              }
            : null,
          borderColor: style.borderLeftColor,
          borderWidth: style.borderLeftWidth,
          borderStyle: style.borderLeftStyle,
          color: style.color,
          expectedBorder: type ? resolveVar(`--md-alert-${type}`) : null,
        };
      }),
      contentLines: [...document.querySelectorAll(".cm-line.cm-alert:not(.cm-alert-header)")].map((el) => ({
        type: alertType(el),
        end: el.classList.contains("cm-alert-end"),
        text: el.textContent,
      })),
      expectedFg: resolveVar("--md-fg"),
    };
  });

  expect(info.headers.map((h) => h.type)).toEqual(["note", "tip", "important", "warning", "caution"]);
  expect(info.headers.map((h) => h.title)).toEqual(["Nota", "Dica", "Importante", "Aviso", "Cuidado"]);
  for (const header of info.headers) {
    expect(header.icon).toEqual({ width: "16", height: "16", viewBox: "0 0 16 16", ariaHidden: "true" });
    expect(header.borderWidth).toBe("4px");
    expect(header.borderStyle).toBe("solid");
    expect(header.borderColor).toBe(header.expectedBorder);
    expect(header.titleColor).toBe(header.expectedBorder);
    expect(header.color).toBe(info.expectedFg);
  }
  expect(new Set(info.headers.map((h) => h.borderColor)).size).toBe(5);

  expect(info.contentLines).toEqual([
    { type: "note", end: true, text: "nota" },
    { type: "tip", end: true, text: "dica" },
    { type: "important", end: true, text: "importante" },
    { type: "warning", end: true, text: "aviso" },
    { type: "caution", end: true, text: "cuidado" },
  ]);

  for (const text of info.renderedLines) {
    expect(text).not.toContain("[!");
    expect(text.trimStart().startsWith(">")).toBe(false);
  }

  expect(await copyViaButton(page)).toBe(docFiveTypes);
  expect(errors).toEqual([]);
});

test("2. detecção aceita variações válidas e rejeita casos sem conteúdo ou aninhados", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = [
    "> [!note]",
    "> minúsculo",
    "",
    ">[!WARNING]",
    "> sem espaço",
    "",
    "   > [!TIP]  ",
    "> recuo",
    "",
    "> [!CAUTION]",
    ">",
    "> linha vazia",
    "",
    "> [!NOTE]",
    ">",
    "",
    "> [!NOTE] mesmo texto",
    "> x",
    "",
    "> [!FOO]",
    "> x",
    "",
    ">> [!NOTE]",
    ">> dentro",
    "",
    "- > [!NOTE]",
    "  > lista",
    "",
    "> citação",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  const info = await page.evaluate(() => {
    const alertType = (el) => {
      const prefix = "cm-alert-";
      const found = [...el.classList].find(
        (c) => c.startsWith(prefix) && /^(note|tip|important|warning|caution)$/.test(c.slice(prefix.length)),
      );
      return found ? found.slice(prefix.length) : null;
    };
    const lines = [...document.querySelectorAll(".cm-line")];
    return {
      alertLines: lines
        .filter((el) => el.classList.contains("cm-alert"))
        .map((el) => ({
          type: alertType(el),
          header: el.classList.contains("cm-alert-header"),
          end: el.classList.contains("cm-alert-end"),
          title: el.querySelector(".cm-alert-title")?.textContent ?? null,
          text: el.textContent.trim(),
        })),
      nonAlertLines: lines
        .filter((el) => !el.classList.contains("cm-alert"))
        .map((el) => el.textContent),
    };
  });

  expect(info.alertLines).toEqual([
    { type: "note", header: true, end: false, title: "Nota", text: "Nota" },
    { type: "note", header: false, end: true, title: null, text: "minúsculo" },
    { type: "warning", header: true, end: false, title: "Aviso", text: "Aviso" },
    { type: "warning", header: false, end: true, title: null, text: "sem espaço" },
    { type: "tip", header: true, end: false, title: "Dica", text: "Dica" },
    { type: "tip", header: false, end: true, title: null, text: "recuo" },
    { type: "caution", header: true, end: false, title: "Cuidado", text: "Cuidado" },
    { type: "caution", header: false, end: false, title: null, text: "" },
    { type: "caution", header: false, end: true, title: null, text: "linha vazia" },
  ]);

  const nonAlertText = info.nonAlertLines.join("\n");
  expect(nonAlertText).toContain("[!NOTE] mesmo texto");
  expect(nonAlertText).toContain("[!FOO]");
  expect(info.nonAlertLines.filter((text) => text.includes("[!NOTE]"))).toHaveLength(4);

  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("3. markdown interno ao alerta continua renderizando e checkbox alterna a fonte", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = ["> [!IMPORTANT]", "> **forte** e `código`", ">", "> - [ ] tarefa", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(title(page)).toHaveText("Importante");
  await expect(page.locator(".cm-line.cm-alert-important")).toHaveCount(4);
  await expect(page.locator(".cm-line.cm-alert-important.cm-alert-header")).toHaveCount(1);
  await expect(page.locator(".cm-line.cm-alert-important.cm-alert-end")).toHaveCount(1);
  await expect(page.locator(".cm-strong")).toHaveText("forte");
  await expect(page.locator(".cm-inline-code")).toHaveText("código");
  const box = page.locator(".cm-line.cm-alert-important input.cm-task-checkbox");
  await expect(box).toHaveCount(1);
  await expect(box).not.toBeChecked();

  const rendered = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(rendered).not.toContain("[!");
  expect(
    (await page.locator(".cm-line").allTextContents()).some((text) => text.trimStart().startsWith(">")),
  ).toBe(false);

  expect(await copyViaButton(page)).toBe(doc);

  await page.locator("input.cm-task-checkbox").click();
  await expect(page.locator("input.cm-task-checkbox")).toBeChecked();
  await expect(title(page)).toHaveText("Importante");
  await expect(page.locator(".cm-line.cm-alert-important")).toHaveCount(4);
  expect(await copyViaButton(page)).toBe(doc.replace("- [ ] tarefa", "- [x] tarefa"));
  expect(errors).toEqual([]);
});

test("4. cabeçalho ativo mostra fonte crua e blur/foco voltam ao render", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = ["> [!NOTE]", "> conteúdo", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(title(page)).toHaveText("Nota");

  await page.keyboard.press("Control+Home");
  await expect(title(page)).toHaveCount(0);
  const headerLine = line(page, 0);
  await expect(headerLine).toHaveClass(/cm-alert/);
  await expect(headerLine).toHaveClass(/cm-alert-note/);
  await expect(headerLine).toHaveClass(/cm-alert-header/);
  const rawHeader = await headerLine.textContent();
  expect(rawHeader).toContain(">");
  expect(rawHeader).toContain("[!NOTE]");
  await expect(headerLine.locator(".cm-link")).toHaveCount(0);
  const contentLine = line(page, 1);
  await expect(contentLine).toHaveClass(/cm-alert-note/);
  expect(await contentLine.textContent()).toBe("conteúdo");

  await page.keyboard.press("Control+End");
  await expect(title(page)).toHaveText("Nota");

  await page.keyboard.press("Control+Home");
  await expect(title(page)).toHaveCount(0);

  await toggleOutline(page).click();
  await expect(title(page)).toHaveText("Nota");
  await expect(headerLine).not.toHaveText(/>/);

  await toggleOutline(page).click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await expect(title(page)).toHaveCount(0);
  expect(await headerLine.textContent()).toContain("> [!NOTE]");

  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("5. clique no título posiciona o cursor no cabeçalho e revela a fonte", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = ["> [!NOTE]", "> texto", "", "fim"].join("\n");
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");

  await expect(title(page)).toHaveText("Nota");
  expect(await copyViaButton(page)).toBe(doc);

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await expect(title(page)).toHaveText("Nota");

  await title(page).click();
  await expect(title(page)).toHaveCount(0);
  const headerLine = line(page, 0);
  const rawHeader = await headerLine.textContent();
  expect(rawHeader).toContain(">");
  expect(rawHeader).toContain("[!NOTE]");
  await expect(headerLine.locator(".cm-link")).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.classList.contains("cm-content") ?? false)).toBe(true);

  await line(page, 3).click();
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(title(page)).toHaveText("Nota");

  await page.keyboard.press("Control+Home");
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press("Control+End");
  await expect(title(page)).toHaveText("Nota");

  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});
