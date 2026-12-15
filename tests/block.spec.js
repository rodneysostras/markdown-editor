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

test("lista com bullets renderiza marcador e revela fonte no início", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "- um\n- dois");

  await expect(line(page, 0).locator(".cm-bullet")).toHaveText("•");
  await expect(line(page, 1).locator(".cm-bullet")).toHaveText("•");
  expect(await line(page, 0).textContent()).toBe("• um");
  expect(await line(page, 1).textContent()).toBe("• dois");
  expect(await line(page, 0).textContent()).not.toContain("- ");
  expect(await line(page, 1).textContent()).not.toContain("- ");

  await page.keyboard.press("Control+Home");
  await expect(line(page, 0).locator(".cm-bullet")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toBe("- um");
  expect(errors).toEqual([]);
});

test("lista ordenada mantém números sem bullet", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "1. um\n2. dois");

  expect(await line(page, 0).textContent()).toBe("1. um");
  expect(await line(page, 1).textContent()).toBe("2. dois");
  await expect(page.locator(".cm-bullet")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("task list renderiza checkboxes sem marcadores no texto", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "- [ ] aberta\n- [x] feita");

  const boxes = page.locator("input.cm-task-checkbox");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).not.toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  await expect(boxes.nth(0)).toHaveAttribute("aria-label", "Tarefa concluída");

  for (let i = 0; i < 2; i++) {
    const text = await line(page, i).textContent();
    expect(text).not.toContain("[ ]");
    expect(text).not.toContain("[x]");
    expect(text).not.toContain("-");
  }
  expect(errors).toEqual([]);
});

test("clique no checkbox alterna fonte sem mover seleção e undo restaura", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const original = "- [ ] aberta\n- [x] feita\n\nfim";
  await setDoc(page, "- [ ] aberta\n- [x] feita");

  const boxes = page.locator("input.cm-task-checkbox");
  await expect(boxes).toHaveCount(2);
  await boxes.nth(0).click();

  await expect(page.locator("input.cm-task-checkbox").nth(0)).toBeChecked();
  const text = await line(page, 0).textContent();
  expect(text).not.toContain("[x]");
  expect(await line(page, 0).locator("input.cm-task-checkbox").count()).toBe(1);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("- [x] aberta\n- [x] feita\n\nfim");

  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+Z");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(original);

  await page.keyboard.press("Control+End");
  await expect(page.locator("input.cm-task-checkbox").nth(0)).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("citação esconde marcadores e mantém profundidade aninhada", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "> cita\n>> aninhada");

  await expect(line(page, 0)).toHaveClass(/cm-blockquote/);
  await expect(line(page, 0)).toHaveClass(/cm-blockquote-1/);
  await expect(line(page, 1)).toHaveClass(/cm-blockquote-2/);
  expect(await line(page, 0).textContent()).toBe("cita");
  expect(await line(page, 1).textContent()).toBe("aninhada");

  await page.keyboard.press("Control+Home");
  expect(await line(page, 0).textContent()).toBe("> cita");
  expect(errors).toEqual([]);
});

test("bloco de código renderiza, esconde crases e clique revela fonte", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "```js\nconst a = 1;\n```");

  const pre = page.locator("pre.cm-code-block");
  await expect(pre).toHaveCount(1);
  await expect(pre.locator("code")).toHaveText("const a = 1;");
  await expect(pre.locator(".cm-code-lang")).toHaveText("js");
  const rendered = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(rendered).not.toContain("`");

  await pre.click();
  await expect(page.locator("pre.cm-code-block")).toHaveCount(0);
  const lines = await page.locator(".cm-line").allTextContents();
  expect(lines.join("\n")).toContain("```");
  expect(lines).toContain("const a = 1;");

  await page.keyboard.press("Shift+End");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("``js");
  expect(errors).toEqual([]);
});

test("fence dentro de citação renderiza sem prefixo e revela com barra", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "> cita\n>\n> ```js\n> const a = 1;\n> ```");

  const pre = page.locator("pre.cm-code-block");
  await expect(pre).toHaveCount(1);
  await expect(pre.locator("code")).toHaveText("const a = 1;");
  expect(await pre.locator("code").textContent()).not.toContain(">");
  await expect(page.locator(".cm-line.cm-blockquote").filter({ hasText: "cita" })).toHaveCount(1);

  await pre.click();
  await expect(page.locator("pre.cm-code-block")).toHaveCount(0);
  const fenceLine = page.locator(".cm-line").filter({ hasText: "```js" });
  await expect(fenceLine).toHaveCount(1);
  await expect(fenceLine).toHaveClass(/cm-blockquote/);
  const revealed = await page.locator(".cm-line").allTextContents();
  expect(revealed.filter((text) => text.includes("```")).length).toBe(2);
  await expect(page.locator(".cm-line.cm-blockquote").filter({ hasText: "cita" })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("código com script permanece texto literal nos widgets", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "```html\n<script>alert(1)</script>\n```");

  const pre = page.locator("pre.cm-code-block");
  await expect(pre).toHaveCount(1);
  expect(await pre.locator("code").textContent()).toBe("<script>alert(1)</script>");
  await expect(pre.locator("script")).toHaveCount(0);
  expect(await pre.evaluate((el) => el.querySelectorAll("script").length)).toBe(0);
  expect(errors).toEqual([]);
});

test("linha horizontal renderiza e revela no início do documento", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "---");

  await expect(page.locator(".cm-hr")).toHaveCount(1);
  await page.keyboard.press("Control+Home");
  await expect(page.locator(".cm-hr")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toBe("---");
  expect(errors).toEqual([]);
});

test("copiar após render de blocos devolve a fonte original", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = [
    "- um",
    "- [ ] aberta",
    "- [x] feita",
    "",
    "1. um",
    "2. dois",
    "",
    "> cita",
    ">> aninhada",
    "",
    "```js",
    "const a = 1;",
    "```",
    "",
    "---",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, text);
  await page.keyboard.press("Control+End");

  await expect(page.locator("pre.cm-code-block")).toHaveCount(1);
  await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
  await expect(page.locator(".cm-bullet").first()).toBeVisible();
  await expect(page.locator(".cm-hr")).toHaveCount(1);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  expect(errors).toEqual([]);
});
