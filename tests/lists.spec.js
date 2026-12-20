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

test("bullets aninhados usam marcadores e recuo por profundidade", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "- um\n  - dois\n    - tres\n      - quatro");

  await expect(line(page, 0)).toHaveClass(/cm-list-item/);
  await expect(line(page, 0)).toHaveClass(/cm-list-depth-1/);
  await expect(line(page, 0).locator(".cm-bullet")).toHaveText("•");
  expect(await line(page, 0).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("0px");
  await expect(line(page, 1)).toHaveClass(/cm-list-depth-2/);
  await expect(line(page, 1).locator(".cm-bullet")).toHaveText("◦");
  expect(await line(page, 1).textContent()).toBe("◦ dois");
  expect(await line(page, 1).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("24px");
  await expect(line(page, 2).locator(".cm-bullet")).toHaveText("▪");
  expect(await line(page, 2).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("48px");
  await expect(line(page, 3).locator(".cm-bullet")).toHaveText("▪");
  expect(await line(page, 3).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("72px");
  expect(errors).toEqual([]);
});

test("lista ordenada aninhada mantém números e recuo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "1. um\n   1. dois\n      1. tres");

  expect(await line(page, 0).textContent()).toBe("1. um");
  expect(await line(page, 1).textContent()).toBe("1. dois");
  expect(await line(page, 2).textContent()).toBe("1. tres");
  for (const [i, depth] of [
    [0, 1],
    [1, 2],
    [2, 3],
  ]) {
    await expect(line(page, i)).toHaveClass(/cm-list-item/);
    await expect(line(page, i)).toHaveClass(new RegExp(`cm-list-depth-${depth}`));
    expect(await line(page, i).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe(`${(depth - 1) * 24}px`);
    await expect(line(page, i).locator(".cm-list-number")).toHaveText("1.");
  }
  await expect(page.locator(".cm-bullet")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("tasks aninhadas mantêm checkboxes e recuo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "- [ ] a\n  - [x] b");

  await expect(line(page, 0)).toHaveClass(/cm-list-depth-1/);
  await expect(line(page, 1)).toHaveClass(/cm-list-depth-2/);
  expect(await line(page, 0).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("0px");
  expect(await line(page, 1).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("24px");
  const boxes = page.locator("input.cm-task-checkbox");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).not.toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  for (let i = 0; i < 2; i++) {
    const text = await line(page, i).textContent();
    expect(text).not.toContain("-");
    expect(text).not.toContain("[ ]");
    expect(text).not.toContain("[x]");
  }
  expect(errors).toEqual([]);
});

test("linha aninhada ativa revela fonte crua e cópia preserva original", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const original = "- um\n  - dois\n\nfim";
  await setDoc(page, "- um\n  - dois");
  await expect(line(page, 1).locator(".cm-bullet")).toHaveText("◦");

  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  expect(await line(page, 1).textContent()).toBe("  - dois");
  await expect(line(page, 1).locator(".cm-bullet")).toHaveCount(0);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(original);
  expect(errors).toEqual([]);
});

test("Tab aninha item e Shift+Tab desaninha mantendo foco no editor", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "- um\n- dois");
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");

  await page.keyboard.press("Tab");
  await expect(line(page, 1)).toHaveClass(/cm-list-depth-2/);
  await expect(line(page, 1).locator(".cm-bullet")).toHaveText("◦");
  expect(await line(page, 1).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("24px");
  expect(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))).toBe(true);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("- um\n  - dois\n\nfim");

  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Tab");
  await expect(line(page, 1)).toHaveClass(/cm-list-depth-1/);
  await expect(line(page, 1).locator(".cm-bullet")).toHaveText("•");
  expect(await line(page, 1).evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("0px");
  expect(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))).toBe(true);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe("- um\n- dois\n\nfim");
  expect(errors).toEqual([]);
});
