import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  openEditor,
  replaceDoc,
  readClipboard,
  installDropStub,
  dropFile,
  disableFsa,
} from "./helpers.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

const status = (page) => page.locator("#status");
const dialog = (page) => page.locator("#unsaved-dialog");

async function focusEnd(page) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
}

async function copyAll(page) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  return readClipboard(page);
}

async function openLinked(page, name, content) {
  await installDropStub(page);
  await dropFile(page, name, content);
  await expect(status(page)).toHaveText(`${name} · Salvo`);
}

async function observeStatus(page) {
  await page.evaluate(() => {
    window.__statusLabels = [];
    new MutationObserver(() => {
      window.__statusLabels.push(document.querySelector("#status").textContent);
    }).observe(document.querySelector("#status"), {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}

test("1. Ctrl+S com vinculado grava antes do debounce e não duplica", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await focusEnd(page);
  await page.keyboard.insertText(" editado");
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => page.evaluate(() => window.__writes), { timeout: 400, intervals: [20] })
    .toEqual([{ name: "notas.md", text: "base editado" }]);
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes)).toEqual([
    { name: "notas.md", text: "base editado" },
  ]);
  expect(errors).toEqual([]);
});

test("2. Ctrl+S sem pendência não grava de novo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.keyboard.press("Control+S");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("3. Ctrl+S desfocado (foco no copiar) grava", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.locator("#copy").focus();
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => page.evaluate(() => window.__writes), { timeout: 400, intervals: [20] })
    .toEqual([{ name: "notas.md", text: "basex" }]);
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("4. Ctrl+S com escrita lenta em voo serializa e última vence", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__writeDelayMs = 200;
  });
  await focusEnd(page);
  await page.keyboard.insertText("1");
  await expect
    .poll(() => page.evaluate(() => window.__activeWrites), { timeout: 3000, intervals: [25] })
    .toBe(1);
  await page.keyboard.insertText("2");
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 3000 })
    .toEqual({ name: "notas.md", text: "base12" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await page.evaluate(() => window.__maxConcurrentWrites)).toBe(1);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes.at(-1))).toEqual({
    name: "notas.md",
    text: "base12",
  });
  expect(await page.evaluate(() => window.__maxConcurrentWrites)).toBe(1);
  expect(errors).toEqual([]);
});

test("5. Ctrl+S após falha mostra erro, mantém doc e próxima tentativa salva", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__failWrites = true;
  });
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.keyboard.press("Control+S");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar", { timeout: 3000 });
  expect(await copyAll(page)).toBe("basex");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  await page.evaluate(() => {
    window.__failWrites = false;
  });
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 3000 })
    .toEqual({ name: "notas.md", text: "basex" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("5b. Ctrl+S após reverter documento para conteúdo salvo limpa falha antiga", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__failWrites = true;
  });
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.keyboard.press("Control+S");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar", { timeout: 3000 });
  await focusEnd(page);
  await page.keyboard.press("Control+Z");
  await expect(status(page)).toHaveText("notas.md · Salvando…");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar", { timeout: 3000 });
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await page.evaluate(() => {
    window.__failWrites = false;
  });
  await page.keyboard.press("Control+S");
  await expect(status(page)).toHaveText("notas.md · Salvo", { timeout: 3000 });
  expect(await copyAll(page)).toBe("base");
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test("6. Ctrl+S sem vínculo baixa markdown.md com feedback temporário", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# Novo\n\n**forte**");
  await observeStatus(page);
  const firstDownload = page.waitForEvent("download", { timeout: 3000 });
  await page.keyboard.press("Control+S");
  const download = await firstDownload;
  expect(download.suggestedFilename()).toBe("markdown.md");
  expect(await readFile(await download.path(), "utf8")).toBe("# Novo\n\n**forte**");
  await expect(dialog(page)).toBeHidden();
  const labels = await page.evaluate(() => window.__statusLabels);
  expect(labels).toContain("Download iniciado");
  expect(labels.some((label) => label.includes("· Salvo"))).toBe(false);
  await expect(status(page)).toHaveText("", { timeout: 4000 });
  await expect(status(page)).toBeHidden();
  await page.locator(".cm-content").click();
  const secondDownload = page.waitForEvent("download", { timeout: 3000 });
  await page.keyboard.press("Control+S");
  const again = await secondDownload;
  expect(again.suggestedFilename()).toBe("markdown.md");
  expect(await readFile(await again.path(), "utf8")).toBe("# Novo\n\n**forte**");
  expect(await page.evaluate(() => window.__statusLabels)).toContain("Download iniciado");
  expect(errors).toEqual([]);
});

test("7. Ctrl+S em somente leitura baixa com nome do arquivo e mantém status", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "nota.md", "# RO");
  await expect(status(page)).toHaveText("nota.md · Somente leitura");
  await focusEnd(page);
  await page.keyboard.insertText("!");
  await observeStatus(page);
  const downloadPromise = page.waitForEvent("download", { timeout: 3000 });
  await page.keyboard.press("Control+S");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("nota.md");
  expect(await readFile(await download.path(), "utf8")).toBe("# RO!");
  await expect(dialog(page)).toBeHidden();
  const labels = await page.evaluate(() => window.__statusLabels);
  expect(labels).toContain("Download iniciado");
  expect(labels.some((label) => label.includes("· Salvo"))).toBe(false);
  await expect(status(page)).toHaveText("nota.md · Somente leitura", { timeout: 4000 });
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test("8. diálogo aberto bloqueia Ctrl+S", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  let downloads = 0;
  page.on("download", () => downloads++);
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Control+S");
  await page.waitForTimeout(300);
  expect(downloads).toBe(0);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  const downloadPromise = page.waitForEvent("download", { timeout: 3000 });
  await page.keyboard.press("Control+S");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("markdown.md");
  expect(await readFile(await download.path(), "utf8")).toBe("texto atual");
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test("9. status alinhado ao toggle e escondido quando vazio", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Um");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  const toggle = page.locator("#outline-toggle");
  const centerDiff = async () => {
    const statusBox = await status(page).boundingBox();
    const toggleBox = await toggle.boundingBox();
    return Math.abs(
      statusBox.y + statusBox.height / 2 - (toggleBox.y + toggleBox.height / 2),
    );
  };
  const expectStatusInHeader = async (expectedHeaderX) => {
    const headerBox = await page.locator("#topbar").boundingBox();
    const statusBox = await status(page).boundingBox();
    const toggleBox = await toggle.boundingBox();
    const topRightBox = await page.locator("#top-right").boundingBox();
    expect(Math.abs(headerBox.x - expectedHeaderX)).toBeLessThanOrEqual(2);
    expect(Math.abs(statusBox.x - (headerBox.x + 52))).toBeLessThanOrEqual(2);
    expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(topRightBox.x + 1);
    expect(topRightBox.x + topRightBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
    expect(statusBox.y).toBeGreaterThanOrEqual(0);
    expect(statusBox.y + statusBox.height).toBeLessThanOrEqual(48);
    expect(Math.abs(toggleBox.x - (headerBox.x + 12))).toBeLessThanOrEqual(2);
    expect(toggleBox.y).toBeGreaterThanOrEqual(0);
    expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  };
  expect(await centerDiff()).toBeLessThanOrEqual(1);
  await expectStatusInHeader(0);
  await toggle.click();
  await page.waitForTimeout(300);
  await expect(status(page)).toBeVisible();
  expect(await centerDiff()).toBeLessThanOrEqual(1);
  await expectStatusInHeader(260);
  const openOutline = await page.locator("#outline").boundingBox();
  expect(Math.abs(openOutline.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(openOutline.y + openOutline.height - 700)).toBeLessThanOrEqual(2);
  const firstOutlineItemY = (await page.locator("#outline .outline-item").first().boundingBox()).y;
  expect(firstOutlineItemY).toBeGreaterThanOrEqual(10);
  expect(firstOutlineItemY).toBeLessThan(48);
  await toggle.click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await centerDiff()).toBeLessThanOrEqual(1);
  await expectStatusInHeader(0);
  await toggle.click();
  await page.waitForTimeout(300);
  await expect(status(page)).toBeVisible();
  expect(await centerDiff()).toBeLessThanOrEqual(1);
  await expectStatusInHeader(260);
  await toggle.click();
  await openEditor(page);
  await expect(status(page)).toBeHidden();
  expect(await status(page).evaluate((el) => getComputedStyle(el).display)).toBe("none");
  expect(errors).toEqual([]);
});

test("10. tabela mantém task literal e checkbox fora da tabela", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc =
    "| Tarefa | Estado |\n| --- | --- |\n| - [ ] fazer | - [x] feito |\n\n- [ ] fora da tabela\n\nfim";
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");
  const table = page.locator("table.cm-table");
  await expect(table).toBeVisible();
  const cells = table.locator("tbody td");
  await expect(cells).toHaveCount(2);
  await expect(cells.nth(0)).toHaveText("- [ ] fazer");
  await expect(cells.nth(1)).toHaveText("- [x] feito");
  await expect(table.locator("input.cm-task-checkbox")).toHaveCount(0);
  await expect(page.locator("input.cm-task-checkbox")).toHaveCount(1);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(doc);
  expect(errors).toEqual([]);
});
