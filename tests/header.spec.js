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
  const share = await page.locator("#share").boundingBox();
  const docs = await page.locator("#docs-link").boundingBox();
  const tasks = await page.locator("#tasks-toggle").boundingBox();
  for (const box of [toggle, status, copy, share, docs, tasks]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(421);
  }
  expect(status.x).toBeGreaterThanOrEqual(toggle.x + toggle.width);
  expect(status.x + status.width).toBeLessThanOrEqual(copy.x + 1);
  expect(copy.x + copy.width).toBeLessThanOrEqual(share.x + 1);
  expect(share.x + share.width).toBeLessThanOrEqual(docs.x + 1);
  expect(docs.x + docs.width).toBeLessThanOrEqual(tasks.x + 1);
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

test("2. drawers e alças vão do topo até embaixo, header sem borda fica entre os drawers e editor começa abaixo do header", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 700 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  await page.getByRole("button", { name: "Índice" }).click();
  await page.waitForTimeout(350);
  await expect(header).not.toHaveClass(/compact/);
  await page.getByRole("button", { name: "Tarefas" }).click();
  await expect(header).toHaveClass(/compact/);
  await page.waitForTimeout(350);
  const top = await header.boundingBox();
  const outline = await page.locator("#outline").boundingBox();
  const tasks = await page.locator("#tasks").boundingBox();
  const editor = await page.locator("#editor").boundingBox();
  const share = await page.locator("#share").boundingBox();
  const docsLink = await page.locator("#docs-link").boundingBox();
  const outlineToggle = await page.locator("#outline-toggle").boundingBox();
  const tasksToggle = await page.locator("#tasks-toggle").boundingBox();
  expect(Math.abs(top.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(top.height - 48)).toBeLessThanOrEqual(1);
  expect(Math.abs(top.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(top.x + top.width - 500)).toBeLessThanOrEqual(2);
  expect(Math.abs(outline.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(outline.width - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(tasks.x - 500)).toBeLessThanOrEqual(2);
  expect(Math.abs(tasks.width - 260)).toBeLessThanOrEqual(2);
  expect(await header.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("0px");
  for (const box of [outline, tasks, await page.locator("#outline-resize").boundingBox(), await page.locator("#tasks-resize").boundingBox()]) {
    expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height - 700)).toBeLessThanOrEqual(2);
  }
  expect(editor.y).toBeGreaterThanOrEqual(47);
  const firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItem.y).toBeLessThan(48);
  const firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);
  await expect(page.locator("#status")).toBeHidden();
  await expect(page.locator("#copy")).toBeHidden();
  await expect(page.locator("#share")).toBeVisible();
  await expect(page.locator("#docs-link")).toBeVisible();
  await expect(page.locator("#outline-toggle")).toBeVisible();
  await expect(page.locator("#tasks-toggle")).toBeVisible();
  for (const box of [share, docsLink, outlineToggle, tasksToggle]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(top.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(top.x + top.width + 1);
  }
  expect(outlineToggle.x + outlineToggle.width).toBeLessThanOrEqual(share.x + 1);
  expect(share.x + share.width).toBeLessThanOrEqual(docsLink.x + 1);
  expect(docsLink.x + docsLink.width).toBeLessThanOrEqual(tasksToggle.x + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("3. em layout push o header acompanha o editor; em gutter/overlay também fica entre os drawers", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const outlineToggle = page.locator("#outline-toggle");
  const tasksToggle = page.locator("#tasks-toggle");
  const layout = () => page.locator("body").getAttribute("data-layout");

  await outlineToggle.click();
  await page.waitForTimeout(350);
  let box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 1000)).toBeLessThanOrEqual(2);
  const outlineBox = await page.locator("#outline").boundingBox();
  expect(Math.abs(outlineBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(outlineBox.width - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(outlineBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(outlineBox.y + outlineBox.height - 800)).toBeLessThanOrEqual(2);
  let firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItem.y).toBeLessThan(48);
  await expect(tasksToggle).toBeVisible();

  await tasksToggle.click();
  await page.waitForTimeout(350);
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 740)).toBeLessThanOrEqual(2);
  for (const drawer of [page.locator("#outline"), page.locator("#tasks")]) {
    const drawerBox = await drawer.boundingBox();
    expect(Math.abs(drawerBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(drawerBox.y + drawerBox.height - 800)).toBeLessThanOrEqual(2);
  }
  firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItem.y).toBeLessThan(48);
  let firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);

  await page.setViewportSize({ width: 1440, height: 900 });
  await outlineToggle.click();
  await page.waitForTimeout(350);
  await tasksToggle.click();
  await page.waitForTimeout(350);
  await outlineToggle.click();
  await page.waitForTimeout(350);
  expect(await layout()).toBe("gutter");
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 1440)).toBeLessThanOrEqual(2);
  const gutterOutline = await page.locator("#outline").boundingBox();
  expect(Math.abs(gutterOutline.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(gutterOutline.width - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(gutterOutline.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(gutterOutline.y + gutterOutline.height - 900)).toBeLessThanOrEqual(2);
  firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItem.y).toBeLessThan(48);
  expect(
    await page.evaluate(() => {
      const el = document.elementFromPoint(10, 10);
      return Boolean(el && el.closest("#outline"));
    }),
  ).toBe(true);
  const content = await page.locator(".cm-content").boundingBox();
  expect(Math.abs(content.x + content.width / 2 - 720)).toBeLessThanOrEqual(2);

  await tasksToggle.click();
  await page.waitForTimeout(350);
  expect(await layout()).toBe("gutter");
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 1180)).toBeLessThanOrEqual(2);
  firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItem.y).toBeLessThan(48);
  firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("4. overlay 500 com tarefas 452: header estreito mantém só o toggle de tarefas acessível e restaura ao fechar", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const tasks = page.locator("#tasks");
  const toggleTasks = page.locator("#tasks-toggle");
  const copy = page.locator("#copy");
  const toggleOutline = page.locator("#outline-toggle");
  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  await page.mouse.move(500, 450);
  await page.mouse.down();
  await page.mouse.move(200, 450, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#tasks-resize")).toHaveAttribute("aria-valuenow", "520");
  await page.setViewportSize({ width: 500, height: 900 });
  await page.waitForTimeout(350);

  const tasksBox = await tasks.boundingBox();
  expect(Math.abs(tasksBox.x - 48)).toBeLessThanOrEqual(2);
  expect(Math.abs(tasksBox.x + tasksBox.width - 500)).toBeLessThanOrEqual(2);
  expect(Math.abs(tasksBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(tasksBox.y + tasksBox.height - 900)).toBeLessThanOrEqual(2);
  const narrowHeader = await header.boundingBox();
  expect(Math.abs(narrowHeader.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(narrowHeader.width - 48)).toBeLessThanOrEqual(2);
  await expect(header).toHaveClass(/compact/);
  await expect(page.locator("#share")).toBeHidden();
  await expect(page.locator("#docs-link")).toBeHidden();
  await expect(copy).toBeHidden();
  await expect(toggleOutline).toBeHidden();
  await expect(toggleTasks).toBeVisible();
  const toggleBox = await toggleTasks.boundingBox();
  expect(toggleBox.x).toBeGreaterThanOrEqual(0);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(49);
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(49);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await toggleTasks.click();
  await page.waitForTimeout(350);
  await expect(tasks).toBeHidden();
  const restored = await header.boundingBox();
  expect(Math.abs(restored.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.width - 500)).toBeLessThanOrEqual(2);
  await expect(page.locator("#share")).toBeVisible();
  await expect(page.locator("#docs-link")).toBeVisible();
  await expect(copy).toBeVisible();
  await expect(toggleOutline).toBeVisible();
  await expect(toggleTasks).toBeVisible();
  expect(errors).toEqual([]);
});

test("5. ambos os drawers cobrindo viewport: header sem vazamento e Escape fecha", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 500, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const toggleOutline = page.locator("#outline-toggle");
  const toggleTasks = page.locator("#tasks-toggle");
  await toggleOutline.click();
  await page.waitForTimeout(350);
  await toggleTasks.click();
  await page.waitForTimeout(350);
  await expect(header).toHaveClass(/compact/);
  const visibleControls = await page.evaluate(() => {
    const ids = ["copy", "share", "docs-link", "status", "doc-count", "outline-toggle", "tasks-toggle"];
    return ids.filter((id) => {
      const el = document.getElementById(id);
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    });
  });
  expect(visibleControls).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(350);
  await expect(page.locator("#outline")).toBeHidden();
  await expect(page.locator("#tasks")).toBeHidden();
  const restored = await header.boundingBox();
  expect(Math.abs(restored.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.width - 500)).toBeLessThanOrEqual(2);
  await expect(page.locator("#copy")).toBeVisible();
  await expect(toggleOutline).toBeVisible();
  await expect(toggleTasks).toBeVisible();
  expect(errors).toEqual([]);
});

test("6. largura do botão copiar não fica obsoleta durante o feedback de cópia", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 800, height: 700 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const copy = page.locator("#copy");
  const toggleOutline = page.locator("#outline-toggle");
  const toggleTasks = page.locator("#tasks-toggle");
  await toggleOutline.click();
  await toggleTasks.click();
  await page.waitForTimeout(350);
  await expect(copy).toBeVisible();
  await copy.click();
  await expect(copy).toHaveText("Copiado");
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("x");
  await page.setViewportSize({ width: 740, height: 700 });
  await page.waitForTimeout(350);
  await expect(copy).toHaveText("Copiar markdown", { timeout: 3000 });
  await expect(copy).toBeHidden();
  await expect(header).toHaveClass(/compact/);
  const headerBox = await header.boundingBox();
  const tasksBox = await toggleTasks.boundingBox();
  expect(tasksBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(tasksBox.x + tasksBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  await expect(toggleOutline).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("7. Escape fecha índice com tarefas aberto e mantém foco em toggle visível", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const outline = page.locator("#outline");
  const tasks = page.locator("#tasks");
  const toggleOutline = page.locator("#outline-toggle");
  const toggleTasks = page.locator("#tasks-toggle");
  await toggleOutline.click();
  await toggleTasks.click();
  await page.waitForTimeout(350);
  await page.mouse.move(500, 450);
  await page.mouse.down();
  await page.mouse.move(200, 450, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#tasks-resize")).toHaveAttribute("aria-valuenow", "520");
  await page.setViewportSize({ width: 500, height: 900 });
  await page.waitForTimeout(350);
  await expect(toggleOutline).toBeHidden();
  await expect(toggleTasks).toBeHidden();
  const outlineItem = outline.locator(".outline-item").first();
  await outlineItem.focus();
  await expect(outlineItem).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(outline).toBeHidden();
  await expect(tasks).toBeVisible();
  await expect(toggleOutline).toBeHidden();
  await expect(toggleTasks).toBeVisible();
  await expect(toggleTasks).toBeFocused();
  expect(errors).toEqual([]);
});
