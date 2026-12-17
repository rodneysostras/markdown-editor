import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, installDropStub, dropFile } from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test("1. header fixo em 420px não sobrepõe status e controles e oculta contador", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 420, height: 700 });
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "relatorio-final-de-projeto.md", "# Nota");
  await expect(page.locator("#status")).toHaveText("relatorio-final-de-projeto.md · Salvo");
  const header = await page.locator("#topbar").boundingBox();
  expect(Math.abs(header.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(header.height - 48)).toBeLessThanOrEqual(1);
  expect(Math.abs(header.width - 420)).toBeLessThanOrEqual(1);
  const toggle = await page.locator("#outline-toggle").boundingBox();
  const status = await page.locator("#status").boundingBox();
  const copy = await page.locator("#copy").boundingBox();
  const tasks = await page.locator("#tasks-toggle").boundingBox();
  for (const box of [toggle, status, copy, tasks]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(421);
  }
  expect(status.x).toBeGreaterThanOrEqual(toggle.x + toggle.width);
  expect(status.x + status.width).toBeLessThanOrEqual(copy.x + 1);
  expect(copy.x + copy.width).toBeLessThanOrEqual(tasks.x + 1);
  const statusStyle = await page.locator("#status").evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      display: s.display,
      overflow: s.overflow,
      textOverflow: s.textOverflow,
      whiteSpace: s.whiteSpace,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    };
  });
  expect(statusStyle.display).not.toBe("flex");
  expect(statusStyle.display).not.toBe("inline-flex");
  expect({
    overflow: statusStyle.overflow,
    textOverflow: statusStyle.textOverflow,
    whiteSpace: statusStyle.whiteSpace,
  }).toEqual({ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
  expect(statusStyle.scrollWidth).toBeGreaterThan(statusStyle.clientWidth);
  await expect(page.locator("#doc-count")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("2. drawers e alças vão do topo até embaixo, header sem borda e editor começa abaixo do header", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 700 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await page.getByRole("button", { name: "Índice" }).click();
  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  const top = await page.locator("#topbar").boundingBox();
  const outline = await page.locator("#outline").boundingBox();
  const tasks = await page.locator("#tasks").boundingBox();
  const editor = await page.locator("#editor").boundingBox();
  const outlineToggle = await page.locator("#outline-toggle").boundingBox();
  const tasksToggle = await page.locator("#tasks-toggle").boundingBox();
  expect(Math.abs(top.height - 48)).toBeLessThanOrEqual(1);
  expect(await page.locator("#topbar").evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("0px");
  for (const box of [outline, tasks, await page.locator("#outline-resize").boundingBox(), await page.locator("#tasks-resize").boundingBox()]) {
    expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height - 700)).toBeLessThanOrEqual(2);
  }
  expect(editor.y).toBeGreaterThanOrEqual(47);
  const firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(48);
  const firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(48);
  expect(outlineToggle.y).toBeGreaterThanOrEqual(0);
  expect(outlineToggle.y + outlineToggle.height).toBeLessThanOrEqual(49);
  expect(tasksToggle.y).toBeGreaterThanOrEqual(0);
  expect(tasksToggle.y + tasksToggle.height).toBeLessThanOrEqual(49);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("3. em push o header é deslocado junto com o editor e não cobre o drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const toggle = page.locator("#outline-toggle");
  const copy = page.locator("#copy");
  const tasksToggle = page.locator("#tasks-toggle");

  let box = await header.boundingBox();
  expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - 1000)).toBeLessThanOrEqual(1);

  await toggle.click();
  await page.waitForTimeout(350);
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 1000)).toBeLessThanOrEqual(2);
  let toggleBox = await toggle.boundingBox();
  expect(toggleBox.x).toBeGreaterThanOrEqual(260);
  const outlineBox = await page.locator("#outline").boundingBox();
  expect(Math.abs(outlineBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(outlineBox.y + outlineBox.height - 800)).toBeLessThanOrEqual(2);
  await expect(tasksToggle).toBeVisible();

  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 740)).toBeLessThanOrEqual(2);
  toggleBox = await toggle.boundingBox();
  expect(toggleBox.x).toBeGreaterThanOrEqual(260);
  const copyBox = await copy.boundingBox();
  const tasksToggleBox = await tasksToggle.boundingBox();
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(740);
  expect(tasksToggleBox.x + tasksToggleBox.width).toBeLessThanOrEqual(740);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
