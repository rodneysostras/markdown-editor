import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, installDropStub, dropFile, readClipboard } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

const counter = (page) => page.locator("#doc-count");
const copyButton = (page) => page.locator("#copy");

async function centerY(locator) {
  const box = await locator.boundingBox();
  return box.y + box.height / 2;
}

test("1. contador começa vazio e fica ao lado do botão copiar com estilo do status", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);

  const count = counter(page);
  await expect(count).toBeVisible();
  await expect(count).toHaveText("0 linhas · 0 caracteres");

  const styles = await page.evaluate(() => {
    const countEl = document.getElementById("doc-count");
    const statusEl = document.getElementById("status");
    const countStyle = getComputedStyle(countEl);
    const statusStyle = getComputedStyle(statusEl);
    return {
      fontSize: countStyle.fontSize,
      fontFamily: countStyle.fontFamily,
      color: countStyle.color,
      statusFontSize: statusStyle.fontSize,
      statusFontFamily: statusStyle.fontFamily,
      statusColor: statusStyle.color,
      parentId: countEl.parentElement.id,
      children: [...document.getElementById("top-right").children].map((el) => el.id),
    };
  });
  expect(styles.fontSize).toBe("12px");
  expect(styles.fontSize).toBe(styles.statusFontSize);
  expect(styles.fontFamily).toBe(styles.statusFontFamily);
  expect(styles.color).toBe(styles.statusColor);
  expect(styles.parentId).toBe("top-right");
  expect(styles.children).toEqual(["doc-count", "copy", "share", "docs-link", "tasks-toggle"]);

  const countBox = await count.boundingBox();
  const copyBox = await copyButton(page).boundingBox();
  expect(countBox.x + countBox.width).toBeLessThanOrEqual(copyBox.x);
  expect(Math.abs((await centerY(count)) - (await centerY(copyButton(page))))).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("2. atualiza ao vivo com singular/plural, espaços, quebras de linha e unicode", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const count = counter(page);

  await replaceDoc(page, "a");
  await expect(count).toHaveText("1 linha · 1 caractere");

  await replaceDoc(page, "ab");
  await expect(count).toHaveText("1 linha · 2 caracteres");

  await replaceDoc(page, "a b");
  await expect(count).toHaveText("1 linha · 3 caracteres");

  await replaceDoc(page, "a\nb");
  await expect(count).toHaveText("2 linhas · 3 caracteres");

  await replaceDoc(page, "a\nb\n");
  await expect(count).toHaveText("3 linhas · 4 caracteres");

  await replaceDoc(page, "😀");
  await expect(count).toHaveText("1 linha · 1 caractere");

  await replaceDoc(page, "ação ção");
  await expect(count).toHaveText("1 linha · 8 caracteres");

  expect(errors).toEqual([]);
});

test("3. acompanha drop, checkbox, digitação/undo e não muda ao redimensionar drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await installDropStub(page);

  await dropFile(page, "notas.md", "# Título\n\n- [ ] tarefa");
  const count = counter(page);
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  await expect(count).toHaveText("3 linhas · 22 caracteres");

  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.locator("#tasks .tasks-checkbox").first().click();
  await expect(page.locator("#tasks .tasks-checkbox").first()).toBeChecked();
  await expect(count).toHaveText("3 linhas · 22 caracteres");

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("\n\nfim");
  await expect(count).toHaveText("5 linhas · 27 caracteres");
  await page.keyboard.press("Control+Z");
  await expect(count).toHaveText("3 linhas · 22 caracteres");

  await page.getByRole("button", { name: "Índice" }).click();
  await page.locator("#outline-resize").focus();
  await page.keyboard.press("ArrowRight");
  const outlineWidth = await page.locator("#outline").evaluate((el) => el.getBoundingClientRect().width);
  expect(outlineWidth).toBeGreaterThan(260);
  await expect(count).toHaveText("3 linhas · 22 caracteres");

  await copyButton(page).click();
  await expect.poll(() => readClipboard(page)).toBe("# Título\n\n- [x] tarefa");
  await expect(count).toHaveText("3 linhas · 22 caracteres");
  expect(errors).toEqual([]);
});

test("4. contador acompanha o grupo do topo direito quando tarefas abre e continua legível", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const count = counter(page);
  const copy = copyButton(page);
  await expect(count).toHaveText("3 linhas · 13 caracteres");

  const beforeCount = await count.boundingBox();
  const beforeCopy = await copy.boundingBox();
  expect(beforeCount.x + beforeCount.width).toBeLessThanOrEqual(beforeCopy.x);

  await page.getByRole("button", { name: "Tarefas" }).click();
  await expect(page.locator("#tasks")).toBeVisible();
  await page.waitForTimeout(300);
  const drawerBox = await page.locator("#tasks").boundingBox();
  expect(Math.abs(drawerBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(drawerBox.y + drawerBox.height - 800)).toBeLessThanOrEqual(2);
  const firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);
  const headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 740)).toBeLessThanOrEqual(2);
  const afterCount = await count.boundingBox();
  const afterCopy = await copy.boundingBox();
  expect(afterCopy.x).toBeLessThan(beforeCopy.x);
  expect(Math.abs(afterCount.x - beforeCount.x - (afterCopy.x - beforeCopy.x))).toBeLessThanOrEqual(2);
  expect(afterCount.x + afterCount.width).toBeLessThanOrEqual(afterCopy.x);
  for (const box of [afterCount, afterCopy]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(headerBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  }
  expect(Math.abs((await centerY(count)) - (await centerY(copy)))).toBeLessThanOrEqual(1);
  await expect(count).toBeVisible();
  expect(errors).toEqual([]);
});

test("5. contador some quando não cabe ao lado do índice e volta quando o espaço retorna", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const count = counter(page);
  await expect(count).toHaveText("3 linhas · 13 caracteres");

  await expect(count).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(count).toBeHidden();

  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(count).toBeVisible();
  await expect(count).toHaveText("3 linhas · 13 caracteres");
  expect(errors).toEqual([]);
});

test("6. contador some em push estreito e volta ao fechar com header deslocado", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const count = counter(page);
  await expect(count).toHaveText("3 linhas · 13 caracteres");
  await expect(count).toBeVisible();

  const dragHandle = async (fromX, toX) => {
    await page.mouse.move(fromX, 450);
    await page.mouse.down();
    await page.mouse.move(toX, 450, { steps: 8 });
    await page.mouse.up();
  };
  await page.getByRole("button", { name: "Índice" }).click();
  await page.getByRole("button", { name: "Tarefas" }).click();
  await dragHandle(260, 400);
  await dragHandle(740, 640);
  await expect
    .poll(async () => (await page.locator("#topbar").boundingBox()).width, { timeout: 2000 })
    .toBeLessThanOrEqual(242);
  const headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.width - 240)).toBeLessThanOrEqual(2);
  await expect(count).toBeHidden();

  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  await expect(count).toBeVisible();
  const headerAfter = await page.locator("#topbar").boundingBox();
  const countBox = await count.boundingBox();
  const toggleBox = await page.locator("#outline-toggle").boundingBox();
  expect(countBox.x).toBeGreaterThanOrEqual(toggleBox.x + toggleBox.width);
  expect(Math.abs(headerAfter.x - 400)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerAfter.width - 600)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
