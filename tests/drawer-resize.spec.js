import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, readClipboard, installDropStub, dropFile } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

const toggleOutline = (page) => page.getByRole("button", { name: "Índice" });
const toggleTasks = (page) => page.getByRole("button", { name: "Tarefas" });
const outlineNav = (page) => page.locator("#outline");
const tasksNav = (page) => page.locator("#tasks");
const outlineResize = (page) => page.locator("#outline-resize");
const tasksResize = (page) => page.locator("#tasks-resize");
const copyButton = (page) => page.locator("#copy");
const settle = (page) => page.waitForTimeout(350);

const centerX = async (locator) => {
  const box = await locator.boundingBox();
  return box.x + box.width / 2;
};
const computed = (locator, prop) => locator.evaluate((el, p) => getComputedStyle(el)[p], prop);
const cssVar = (page, name) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const inlineVar = (page, name) =>
  page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
const editorMargins = (page) =>
  page.locator("#editor").evaluate((el) => {
    const style = getComputedStyle(el);
    return { left: style.marginLeft, right: style.marginRight };
  });
const layout = (page) => page.locator("body").getAttribute("data-layout");
const noHorizontalScroll = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

function expectNear(actual, expected, tol = 2) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
}

async function pollWidth(locator, expected, tol = 2) {
  await expect
    .poll(async () => {
      const box = await locator.boundingBox();
      return box ? Math.abs(box.width - expected) : Number.POSITIVE_INFINITY;
    }, { timeout: 2000 })
    .toBeLessThanOrEqual(tol);
}

async function expectBox(locator, left, right, tol = 2) {
  const box = await locator.boundingBox();
  expect(Math.abs(box.x - left)).toBeLessThanOrEqual(tol);
  expect(Math.abs(box.x + box.width - right)).toBeLessThanOrEqual(tol);
}

async function dragHandle(page, fromX, toX, y = 450) {
  await page.mouse.move(fromX, y);
  await page.mouse.down();
  await page.mouse.move(toX, y, { steps: 8 });
  await page.mouse.up();
}

async function copyViaButton(page) {
  const button = copyButton(page);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  await button.click();
  await expect(button).toHaveText("Copiado");
  const text = await readClipboard(page);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  return text;
}

test("1. alças ocultas/visíveis e centradas", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const outlineHandle = outlineResize(page);
  const tasksHandle = tasksResize(page);

  await expect(outlineHandle).toBeAttached();
  await expect(tasksHandle).toBeAttached();
  await expect(outlineHandle).toBeHidden();
  await expect(tasksHandle).toBeHidden();
  await expect(outlineHandle).toHaveAttribute("tabindex", "-1");
  await expect(tasksHandle).toHaveAttribute("tabindex", "-1");
  expect(await layout(page)).toBe("gutter");

  await toggleOutline(page).click();
  await settle(page);
  await expect(outlineHandle).toBeVisible();
  await expect(tasksHandle).toBeHidden();
  await expect(tasksHandle).toHaveAttribute("tabindex", "-1");
  const outlineSeparator = page.getByRole("separator", { name: "Redimensionar índice" });
  await expect(outlineSeparator).toBeVisible();
  await expect(outlineSeparator).toHaveAttribute("aria-orientation", "vertical");
  await expect(outlineSeparator).toHaveAttribute("aria-controls", "outline");
  await expect(outlineSeparator).toHaveAttribute("aria-valuemin", "260");
  await expect(outlineSeparator).toHaveAttribute("aria-valuemax", "520");
  await expect(outlineSeparator).toHaveAttribute("aria-valuenow", "260");
  await expect(outlineSeparator).toHaveAttribute("tabindex", "0");
  const outlineBox = await outlineNav(page).boundingBox();
  expectNear(await centerX(outlineHandle), outlineBox.x + outlineBox.width, 1);
  expectNear(await centerX(outlineHandle), 260, 1);

  await toggleOutline(page).click();
  await settle(page);
  await expect(outlineHandle).toBeHidden();
  await expect(outlineHandle).toHaveAttribute("tabindex", "-1");
  expect(await layout(page)).toBe("gutter");

  await toggleTasks(page).click();
  await settle(page);
  await expect(tasksHandle).toBeVisible();
  await expect(outlineHandle).toBeHidden();
  const tasksSeparator = page.getByRole("separator", { name: "Redimensionar tarefas" });
  await expect(tasksSeparator).toBeVisible();
  await expect(tasksSeparator).toHaveAttribute("aria-controls", "tasks");
  await expect(tasksSeparator).toHaveAttribute("aria-valuenow", "260");
  await expect(tasksSeparator).toHaveAttribute("tabindex", "0");
  const tasksBox = await tasksNav(page).boundingBox();
  expectNear(await centerX(tasksHandle), tasksBox.x, 1);
  expectNear(await centerX(tasksHandle), 740, 1);

  await toggleTasks(page).click();
  await settle(page);
  await expect(tasksHandle).toBeHidden();
  await expect(tasksHandle).toHaveAttribute("tabindex", "-1");
  expect(await layout(page)).toBe("gutter");
  expect(errors).toEqual([]);
});

test("2. arrastar índice alarga e derivados acompanham", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await installDropStub(page);
  const doc = "# Um\n\n- [ ] a";
  await dropFile(page, "notas.md", doc);
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  await toggleOutline(page).click();
  await settle(page);

  await dragHandle(page, 260, 420);
  await pollWidth(outlineNav(page), 420);
  const navBox = await outlineNav(page).boundingBox();
  expectNear(navBox.x, 0);
  expect(navBox.y).toBeGreaterThanOrEqual(-1);
  expect(navBox.y).toBeLessThanOrEqual(1);
  expectNear(navBox.y + navBox.height, 800);
  expect(await cssVar(page, "--outline-w")).toBe("420px");
  expect(await inlineVar(page, "--outline-w")).toBe("420px");
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "420");
  const firstOutlineItemY = (await outlineNav(page).locator(".outline-item").first().boundingBox()).y;
  expect(firstOutlineItemY).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItemY).toBeLessThan(48);
  const editor = page.locator("#editor");
  const editorBox = await editor.boundingBox();
  expectNear(editorBox.x, 420);
  const headerBox = await page.locator("#topbar").boundingBox();
  expectNear(headerBox.x, 420);
  expectNear(headerBox.x + headerBox.width, 1000);
  const toggleBox = await toggleOutline(page).boundingBox();
  expectNear(toggleBox.x, headerBox.x + 12);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  const status = page.locator("#status");
  await expect(status).toBeVisible();
  const statusBox = await status.boundingBox();
  expectNear(statusBox.x, headerBox.x + 52);
  expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  expect(statusBox.y).toBeGreaterThanOrEqual(0);
  expect(statusBox.y + statusBox.height).toBeLessThanOrEqual(48);
  expect(await layout(page)).toBe("push");
  expect(editorBox.y).toBeGreaterThanOrEqual(47);
  expect(await editor.evaluate((el) => getComputedStyle(el).marginLeft)).toBe("420px");
  const content = page.locator(".cm-content");
  const contentBox = await content.boundingBox();
  expectNear(contentBox.width, 580, 3);
  expectNear(await centerX(content), 710, 3);
  expect(contentBox.x).toBeGreaterThanOrEqual(420);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("3. limites 260/520 no índice", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await settle(page);

  await dragHandle(page, 260, 40);
  await pollWidth(outlineNav(page), 260);
  expect(await cssVar(page, "--outline-w")).toBe("260px");
  await expectBox(outlineNav(page), 0, 260);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "260");

  await dragHandle(page, 260, 900);
  await pollWidth(outlineNav(page), 520);
  expect(await cssVar(page, "--outline-w")).toBe("520px");
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "520");
  await expectBox(outlineNav(page), 0, 520);
  const headerBox = await page.locator("#topbar").boundingBox();
  expectNear(headerBox.x, 520);
  expectNear(headerBox.x + headerBox.width, 1000);
  const toggleBox = await toggleOutline(page).boundingBox();
  expectNear(toggleBox.x, headerBox.x + 12);
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  const navBox = await outlineNav(page).boundingBox();
  expect(Math.abs(navBox.y)).toBeLessThanOrEqual(1);
  expectNear(navBox.y + navBox.height, 800);
  const firstOutlineItemY = (await outlineNav(page).locator(".outline-item").first().boundingBox()).y;
  expect(firstOutlineItemY).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItemY).toBeLessThan(48);
  expect(await page.locator("#editor").evaluate((el) => getComputedStyle(el).marginLeft)).toBe("520px");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("4. arrastar tarefas, teto 520 e duplo clique reseta", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  const doc = "# Um\n\n- [ ] a";
  await replaceDoc(page, doc);
  await toggleTasks(page).click();
  await settle(page);

  await dragHandle(page, 740, 580);
  await pollWidth(tasksNav(page), 420);
  await expectBox(tasksNav(page), 580, 1000);
  expect(await cssVar(page, "--tasks-w")).toBe("420px");
  expect(await inlineVar(page, "--tasks-w")).toBe("420px");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "420");
  const topRight = page.locator("#top-right");
  const headerLocator = page.locator("#topbar");
  const expectInHeader = async (locator) => {
    const headerBox = await headerLocator.boundingBox();
    const box = await locator.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(48);
    expect(box.x).toBeGreaterThanOrEqual(headerBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
    return box;
  };
  let headerBox = await headerLocator.boundingBox();
  expectNear(headerBox.x, 0);
  expectNear(headerBox.x + headerBox.width, 1000 - 420);
  const topRightBox = await expectInHeader(topRight);
  expectNear(topRightBox.x + topRightBox.width, headerBox.x + headerBox.width - 16);
  const navBox = await tasksNav(page).boundingBox();
  expect(Math.abs(navBox.y)).toBeLessThanOrEqual(1);
  expectNear(navBox.y + navBox.height, 800);
  const firstTaskItemY = (await tasksNav(page).locator(".tasks-item").first().boundingBox()).y;
  expect(firstTaskItemY).toBeGreaterThanOrEqual(10);
  expect(firstTaskItemY).toBeLessThan(48);
  const tasksToggleBox = await expectInHeader(toggleTasks(page));
  const copy = copyButton(page);
  await expect(copy).toBeVisible();
  const copyBox = await expectInHeader(copy);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(tasksToggleBox.x);
  const editor = page.locator("#editor");
  expect(await editor.evaluate((el) => getComputedStyle(el).marginRight)).toBe("420px");
  const content = page.locator(".cm-content");
  const contentBox = await content.boundingBox();
  expectNear(contentBox.width, 580, 3);
  expectNear(await centerX(content), 290, 3);
  expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(580 + 2);
  expect(await layout(page)).toBe("push");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(await copyViaButton(page)).toBe(doc);

  await dragHandle(page, 580, 40);
  await pollWidth(tasksNav(page), 520);
  await expectBox(tasksNav(page), 480, 1000);
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "520");
  const maxNavBox = await tasksNav(page).boundingBox();
  expect(Math.abs(maxNavBox.y)).toBeLessThanOrEqual(1);
  expectNear(maxNavBox.y + maxNavBox.height, 800);
  const maxFirstTaskItemY = (await tasksNav(page).locator(".tasks-item").first().boundingBox()).y;
  expect(maxFirstTaskItemY).toBeGreaterThanOrEqual(10);
  expect(maxFirstTaskItemY).toBeLessThan(48);
  const maxToggleBox = await expectInHeader(toggleTasks(page));
  const maxCopyBox = await expectInHeader(copy);
  expect(maxCopyBox.x + maxCopyBox.width).toBeLessThanOrEqual(maxToggleBox.x);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.mouse.dblclick(480, 450);
  await settle(page);
  await expectBox(tasksNav(page), 740, 1000);
  await pollWidth(tasksNav(page), 260);
  expect(await cssVar(page, "--tasks-w")).toBe("260px");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "260");
  headerBox = await headerLocator.boundingBox();
  expectNear(headerBox.x, 0);
  expectNear(headerBox.x + headerBox.width, 1000 - 260);
  const resetTopRight = await expectInHeader(topRight);
  expectNear(resetTopRight.x + resetTopRight.width, headerBox.x + headerBox.width - 16);
  expectNear((await expectInHeader(toggleTasks(page))).x + 28, headerBox.x + headerBox.width - 16);
  expect(await editor.evaluate((el) => getComputedStyle(el).marginRight)).toBe("260px");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("5. larguras independentes, reabrir mantém e duplo clique reseta", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await toggleTasks(page).click();
  await settle(page);

  await dragHandle(page, 260, 400);
  await pollWidth(outlineNav(page), 400);
  await dragHandle(page, 740, 640);
  await pollWidth(tasksNav(page), 360);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "400");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "360");
  await expectBox(outlineNav(page), 0, 400);
  await expectBox(tasksNav(page), 640, 1000);
  expect(await editorMargins(page)).toEqual({ left: "400px", right: "360px" });
  const content = page.locator(".cm-content");
  const contentBox = await content.boundingBox();
  expectNear(contentBox.width, 240, 3);
  expectNear(await centerX(content), 520, 3);
  const bothHeaderBox = await page.locator("#topbar").boundingBox();
  expectNear(bothHeaderBox.x, 400);
  expectNear(bothHeaderBox.x + bothHeaderBox.width, 640);
  expect(await noHorizontalScroll(page)).toBe(true);

  await toggleOutline(page).click();
  await settle(page);
  await expect(outlineNav(page)).toBeHidden();
  await toggleOutline(page).click();
  await settle(page);
  await expect(outlineNav(page)).toBeVisible();
  await pollWidth(outlineNav(page), 400);
  await toggleTasks(page).click();
  await settle(page);
  await expect(tasksNav(page)).toBeHidden();
  await toggleTasks(page).click();
  await settle(page);
  await expect(tasksNav(page)).toBeVisible();
  await pollWidth(tasksNav(page), 360);

  await page.mouse.dblclick(400, 450);
  await settle(page);
  await pollWidth(outlineNav(page), 260);
  await pollWidth(tasksNav(page), 360);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "260");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "360");
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "360px" });
  const finalBox = await content.boundingBox();
  expectNear(finalBox.width, 380, 3);
  expectNear(await centerX(content), 450, 3);
  expect(await layout(page)).toBe("push");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("6. teclado nas alças ajusta em passos de 16px", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await settle(page);

  const outlineHandle = outlineResize(page);
  await outlineHandle.focus();
  await expect(outlineHandle).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await pollWidth(outlineNav(page), 308);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "308");
  expect(await cssVar(page, "--outline-w")).toBe("308px");
  await expect(outlineHandle).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await pollWidth(outlineNav(page), 292);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "292");
  await expect(outlineHandle).toBeFocused();
  expect(await noHorizontalScroll(page)).toBe(true);

  await toggleTasks(page).click();
  await settle(page);
  const tasksHandle = tasksResize(page);
  await tasksHandle.focus();
  await expect(tasksHandle).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await pollWidth(tasksNav(page), 292);
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "292");
  await page.keyboard.press("ArrowRight");
  await pollWidth(tasksNav(page), 276);
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "276");
  expect(await cssVar(page, "--tasks-w")).toBe("276px");
  await expect(tasksHandle).toBeFocused();
  expect(await layout(page)).toBe("push");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("7. piso de conteúdo com ambos abertos dá prioridade ao arrastado", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await toggleTasks(page).click();
  await settle(page);
  const content = page.locator(".cm-content");

  await dragHandle(page, 260, 800);
  await pollWidth(outlineNav(page), 500);
  await pollWidth(tasksNav(page), 260);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "500");
  await expectBox(outlineNav(page), 0, 500);
  await expectBox(tasksNav(page), 740, 1000);
  expect(await editorMargins(page)).toEqual({ left: "500px", right: "260px" });
  const editorBox = await page.locator("#editor").boundingBox();
  expectNear(editorBox.x, 500);
  expectNear(editorBox.width, 240, 2);
  let contentBox = await content.boundingBox();
  expectNear(contentBox.width, 240, 3);
  expectNear(await centerX(content), 620, 3);
  expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(740 + 2);
  expect(await noHorizontalScroll(page)).toBe(true);

  await dragHandle(page, 740, 200);
  await pollWidth(tasksNav(page), 500);
  await pollWidth(outlineNav(page), 260);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "260");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "500");
  await expectBox(outlineNav(page), 0, 260);
  await expectBox(tasksNav(page), 500, 1000);
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "500px" });
  const finalEditorBox = await page.locator("#editor").boundingBox();
  expectNear(finalEditorBox.x, 260);
  expectNear(finalEditorBox.width, 240, 2);
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 240, 3);
  expectNear(await centerX(content), 380, 3);
  expect(await layout(page)).toBe("push");
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("8. resize da janela re-clampa e overlay preserva o armazenado", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await toggleTasks(page).click();
  await settle(page);
  const content = page.locator(".cm-content");

  await dragHandle(page, 260, 520);
  await pollWidth(outlineNav(page), 520);
  await dragHandle(page, 1180, 780);
  await pollWidth(tasksNav(page), 520);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "520");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "520");
  expect(await layout(page)).toBe("push");
  expect(await editorMargins(page)).toEqual({ left: "520px", right: "520px" });
  let contentBox = await content.boundingBox();
  expectNear(contentBox.width, 400, 3);
  expectNear(await centerX(content), 720, 3);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 1000, height: 900 });
  await settle(page);
  await pollWidth(outlineNav(page), 260);
  await pollWidth(tasksNav(page), 500);
  await expect(outlineResize(page)).toHaveAttribute("aria-valuenow", "260");
  await expect(tasksResize(page)).toHaveAttribute("aria-valuenow", "500");
  expect(await layout(page)).toBe("push");
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "500px" });
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 240, 3);
  expectNear(await centerX(content), 380, 3);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 760, height: 900 });
  await settle(page);
  expect(await layout(page)).toBe("overlay");
  await expectBox(outlineNav(page), 0, 260);
  await expectBox(tasksNav(page), 260, 760);
  await pollWidth(tasksNav(page), 500);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 760, 3);
  expectNear(await centerX(content), 380, 3);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  expect(await layout(page)).toBe("push");
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "500px" });
  const editorBox = await page.locator("#editor").boundingBox();
  expectNear(editorBox.x, 260);
  expectNear(editorBox.width, 680, 2);
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 680, 3);
  expectNear(await centerX(content), 600, 3);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("9. limiar calha ↔ empurrão com largura arrastada", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleOutline(page).click();
  await settle(page);
  const content = page.locator(".cm-content");

  expect(await layout(page)).toBe("gutter");
  let contentBox = await content.boundingBox();
  expectNear(contentBox.width, 820, 3);
  expectNear(await centerX(content), 720, 3);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  expect(await noHorizontalScroll(page)).toBe(true);

  await dragHandle(page, 260, 520);
  await pollWidth(outlineNav(page), 520);
  await settle(page);
  expect(await layout(page)).toBe("push");
  expect(await editorMargins(page)).toEqual({ left: "520px", right: "0px" });
  const editorBox = await page.locator("#editor").boundingBox();
  expectNear(editorBox.x, 520);
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 820, 3);
  expectNear(await centerX(content), 980, 3);
  expect(contentBox.x).toBeGreaterThanOrEqual(520);
  const splitHeaderBox = await page.locator("#topbar").boundingBox();
  expectNear(splitHeaderBox.x, 520);
  expectNear(splitHeaderBox.x + splitHeaderBox.width, 1440);
  const splitToggleBox = await toggleOutline(page).boundingBox();
  expectNear(splitToggleBox.x, splitHeaderBox.x + 12);
  expect(splitToggleBox.y).toBeGreaterThanOrEqual(0);
  expect(splitToggleBox.y + splitToggleBox.height).toBeLessThanOrEqual(48);
  const splitOutlineNav = await outlineNav(page).boundingBox();
  expect(Math.abs(splitOutlineNav.y)).toBeLessThanOrEqual(1);
  expectNear(splitOutlineNav.y + splitOutlineNav.height, 900);
  const firstOutlineItemY = (await outlineNav(page).locator(".outline-item").first().boundingBox()).y;
  expect(firstOutlineItemY).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItemY).toBeLessThan(48);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 1900, height: 900 });
  await settle(page);
  expect(await layout(page)).toBe("gutter");
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 820, 3);
  expectNear(await centerX(content), 950, 3);
  await expectBox(outlineNav(page), 0, 520);
  const gutterHeaderBox = await page.locator("#topbar").boundingBox();
  expectNear(gutterHeaderBox.x, 520);
  expectNear(gutterHeaderBox.x + gutterHeaderBox.width, 1900);
  expectNear((await toggleOutline(page).boundingBox()).x, gutterHeaderBox.x + 12);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  expect(await layout(page)).toBe("push");
  expect(await editorMargins(page)).toEqual({ left: "520px", right: "0px" });
  const pushedHeaderBox = await page.locator("#topbar").boundingBox();
  expectNear(pushedHeaderBox.x, 520);
  expectNear(pushedHeaderBox.x + pushedHeaderBox.width, 1440);
  expectNear((await toggleOutline(page).boundingBox()).x, pushedHeaderBox.x + 12);
  contentBox = await content.boundingBox();
  expectNear(await centerX(content), 980, 3);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("10. overlay pequeno mantém largura arrastada e limita a exibição", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await toggleTasks(page).click();
  await settle(page);
  const content = page.locator(".cm-content");
  const topRight = page.locator("#top-right");

  await dragHandle(page, 500, 200);
  await pollWidth(tasksNav(page), 520);
  await expectBox(tasksNav(page), 240, 760);
  expect(await layout(page)).toBe("overlay");
  const overlayHeader = page.locator("#topbar");
  const overlayHeaderBox = await overlayHeader.boundingBox();
  const expectInOverlayHeader = async (locator) => {
    const box = await locator.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(48);
    expect(box.x).toBeGreaterThanOrEqual(overlayHeaderBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(overlayHeaderBox.x + overlayHeaderBox.width + 1);
    return box;
  };
  expect(Math.abs(overlayHeaderBox.height - 48)).toBeLessThanOrEqual(1);
  expectNear(overlayHeaderBox.x, 0);
  expectNear(overlayHeaderBox.x + overlayHeaderBox.width, 240);
  await expect(overlayHeader).toHaveClass(/compact/);
  const overlayTopRight = await expectInOverlayHeader(topRight);
  expectNear(overlayTopRight.x + overlayTopRight.width, overlayHeaderBox.x + overlayHeaderBox.width - 4);
  const overlayNav = await tasksNav(page).boundingBox();
  expect(Math.abs(overlayNav.y)).toBeLessThanOrEqual(1);
  expectNear(overlayNav.y + overlayNav.height, 900);
  const firstTaskItemY = (await tasksNav(page).locator(".tasks-item").first().boundingBox()).y;
  expect(firstTaskItemY).toBeGreaterThanOrEqual(10);
  expect(firstTaskItemY).toBeLessThan(48);
  const toggleBox = await expectInOverlayHeader(toggleTasks(page));
  const copy = copyButton(page);
  const share = page.locator("#share");
  const docs = page.locator("#docs-link");
  await expect(copy).toBeHidden();
  await expect(share).toBeVisible();
  await expect(docs).toBeVisible();
  const shareBox = await expectInOverlayHeader(share);
  const docsBox = await expectInOverlayHeader(docs);
  expect(shareBox.x + shareBox.width).toBeLessThanOrEqual(docsBox.x);
  expect(docsBox.x + docsBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  let contentBox = await content.boundingBox();
  expectNear(contentBox.width, 760, 3);
  expectNear(await centerX(content), 380, 3);
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 500, height: 900 });
  await settle(page);
  expect(await layout(page)).toBe("overlay");
  expect(await inlineVar(page, "--tasks-w")).toBe("520px");
  await pollWidth(tasksNav(page), 452);
  await expectBox(tasksNav(page), 48, 500);
  const narrowHeaderBox = await overlayHeader.boundingBox();
  const expectInNarrowHeader = async (locator) => {
    const box = await locator.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(48);
    expect(box.x).toBeGreaterThanOrEqual(narrowHeaderBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(narrowHeaderBox.x + narrowHeaderBox.width + 1);
    return box;
  };
  expectNear(narrowHeaderBox.x, 0);
  expectNear(narrowHeaderBox.x + narrowHeaderBox.width, 48);
  await expect(overlayHeader).toHaveClass(/compact/);
  await expect(copy).toBeHidden();
  await expect(page.locator("#outline-toggle")).toBeHidden();
  const narrowTopRight = await expectInNarrowHeader(topRight);
  expectNear(narrowTopRight.x + narrowTopRight.width, narrowHeaderBox.x + narrowHeaderBox.width - 4);
  const narrowNav = await tasksNav(page).boundingBox();
  expect(Math.abs(narrowNav.y)).toBeLessThanOrEqual(1);
  expectNear(narrowNav.y + narrowNav.height, 900);
  const narrowFirstTaskItemY = (await tasksNav(page).locator(".tasks-item").first().boundingBox()).y;
  expect(narrowFirstTaskItemY).toBeGreaterThanOrEqual(10);
  expect(narrowFirstTaskItemY).toBeLessThan(48);
  const narrowToggleBox = await expectInNarrowHeader(toggleTasks(page));
  expect(narrowToggleBox.x).toBeGreaterThanOrEqual(0);
  expect(narrowToggleBox.x + narrowToggleBox.width).toBeLessThanOrEqual(49);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 760, height: 900 });
  await settle(page);
  await pollWidth(tasksNav(page), 520);
  await expectBox(tasksNav(page), 240, 760);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("11. regressão de layout, preview limpo e cópia após arrastes", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  const doc = "# Um\n\n- [ ] a\n\nfim";
  await replaceDoc(page, doc);
  await page.locator(".cm-content").focus();
  await page.keyboard.press("Control+End");
  await toggleOutline(page).click();
  await toggleTasks(page).click();
  await settle(page);
  const content = page.locator(".cm-content");

  expect(await layout(page)).toBe("push");
  await expectBox(outlineNav(page), 0, 260);
  await expectBox(tasksNav(page), 740, 1000);
  let contentBox = await content.boundingBox();
  expectNear(contentBox.width, 480, 3);
  expectNear(await centerX(content), 500, 3);
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "260px" });
  expect(await noHorizontalScroll(page)).toBe(true);

  await dragHandle(page, 260, 400);
  await pollWidth(outlineNav(page), 400);
  await dragHandle(page, 740, 680);
  await pollWidth(tasksNav(page), 320);
  await expectBox(outlineNav(page), 0, 400);
  await expectBox(tasksNav(page), 680, 1000);
  expect(await editorMargins(page)).toEqual({ left: "400px", right: "320px" });
  contentBox = await content.boundingBox();
  expectNear(contentBox.width, 280, 3);
  expectNear(await centerX(content), 540, 3);
  expect(await layout(page)).toBe("push");
  expect(await noHorizontalScroll(page)).toBe(true);

  await tasksResize(page).focus();
  await expect(tasksResize(page)).toBeFocused();
  const rendered = await page.locator(".cm-line").allTextContents();
  expect(rendered.some((text) => /^#{1,6} /.test(text))).toBe(false);
  expect(rendered.some((text) => text.includes("[ ]") || text.includes("[x]"))).toBe(false);
  expect(rendered).toContain("Um");
  expect(rendered).toContain("fim");
  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});
