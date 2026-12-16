import { test, expect } from "@playwright/test";
import {
  openEditor,
  readClipboard,
  installDropStub,
  disableFsa,
  dropFile,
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

test("1. debounce e gravação do documento inteiro", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "inicial");
  await focusEnd(page);
  await page.keyboard.insertText(" + novo");
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("notas.md · Salvando…");
  await expect
    .poll(() => page.evaluate(() => window.__writes), { timeout: 2000 })
    .toEqual([{ name: "notas.md", text: "inicial + novo" }]);
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("inicial + novo");
  expect(errors).toEqual([]);
});

test("2. escritas serializadas com edição durante escrita", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__writeDelayMs = 150;
  });
  await focusEnd(page);
  await page.keyboard.insertText("1");
  await expect
    .poll(() => page.evaluate(() => window.__activeWrites), {
      timeout: 3000,
      intervals: [25],
    })
    .toBe(1);
  await page.keyboard.insertText("2");
  await expect
    .poll(() => page.evaluate(() => window.__writes.length), { timeout: 3000 })
    .toBeGreaterThanOrEqual(1);
  await expect
    .poll(() => page.evaluate(() => window.__activeWrites), {
      timeout: 3000,
      intervals: [25],
    })
    .toBe(1);
  await page.keyboard.insertText("3");
  await expect
    .poll(() => page.evaluate(() => window.__writes.length), { timeout: 4000 })
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 4000 })
    .toEqual({ name: "notas.md", text: "base123" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await page.evaluate(() => window.__maxConcurrentWrites)).toBe(1);
  expect(await copyAll(page)).toBe("base123");
  expect(errors).toEqual([]);
});

test("3. flush em visibilitychange", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "inicial");
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 350 })
    .toEqual({ name: "notas.md", text: "inicialx" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("4. flush em pagehide", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "inicial");
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
  });
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 350 })
    .toEqual({ name: "notas.md", text: "inicialx" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("5. falha de escrita mantém o texto e próxima alteração tenta de novo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__failWrites = true;
  });
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  expect(await copyAll(page)).toBe("basex");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  await page.evaluate(() => {
    window.__failWrites = false;
  });
  await focusEnd(page);
  await page.keyboard.insertText("y");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "basexy" });
  expect(await copyAll(page)).toBe("basexy");
  expect(errors).toEqual([]);
});

test("6. toggle de checkbox e undo disparam auto-save", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "- [ ] tarefa");
  const checkbox = page.locator("input.cm-task-checkbox");
  await checkbox.click();
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "- [x] tarefa" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await checkbox.click();
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "- [ ] tarefa" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Z");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "- [x] tarefa" });
  await page.keyboard.press("Control+Z");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "- [ ] tarefa" });
  expect(await copyAll(page)).toBe("- [ ] tarefa");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("7. trocar de arquivo vinculado com edição pendente grava o antigo primeiro", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__writeDelayMs = 150;
  });
  await focusEnd(page);
  await page.keyboard.insertText("pendente");
  await dropFile(page, "outro.md", "# Outro");
  await expect(status(page)).toHaveText("outro.md · Salvo");
  expect(await copyAll(page)).toBe("# Outro");
  await expect(dialog(page)).toBeHidden();
  const writes = await page.evaluate(() => window.__writes);
  expect(writes[0]).toEqual({ name: "notas.md", text: "basependente" });
  expect(writes.filter((w) => w.name === "outro.md")).toEqual([]);
  expect(errors).toEqual([]);
});

test("8. troca de arquivo aborta se o flush do vinculado falhar", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__failWrites = true;
  });
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await dropFile(page, "outro.md", "# Outro");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  expect(await copyAll(page)).toBe("basex");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  await expect(dialog(page)).toBeHidden();
  const writes = await page.evaluate(() => window.__writes);
  expect(writes.filter((w) => w.name === "outro.md")).toEqual([]);
  await page.evaluate(() => {
    window.__failWrites = false;
  });
  await focusEnd(page);
  await page.keyboard.insertText("y");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "basexy" });
  expect(await copyAll(page)).toBe("basexy");
  expect(errors).toEqual([]);
});

test("9. digitar em arquivo somente leitura não agenda gravação nem muda status", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "nota.md", "# RO");
  await expect(status(page)).toHaveText("nota.md · Somente leitura");
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("nota.md · Somente leitura");
  expect(errors).toEqual([]);
});

test("10. cópia após salvar devolve o markdown exato escrito", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "# T\n\n- [ ] item");
  await focusEnd(page);
  await page.keyboard.insertText(" + fim");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  const expected = "# T\n\n- [ ] item + fim";
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: expected });
  expect(await copyAll(page)).toBe(expected);
  expect(errors).toEqual([]);
});

test("11. flush com arquivo somente leitura não grava, não muda status e não trava a página", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "nota.md", "# RO");
  await expect(status(page)).toHaveText("nota.md · Somente leitura");
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
  expect(await page.evaluate(() => 1)).toBe(1);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("nota.md · Somente leitura");
  expect(errors).toEqual([]);
});

test("13. flush após falha de escrita tenta novamente uma única vez", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await openLinked(page, "notas.md", "base");
  await page.evaluate(() => {
    window.__failWrites = true;
  });
  await focusEnd(page);
  await page.keyboard.insertText("x");
  await expect(status(page)).toHaveText("notas.md · Falha ao salvar");
  await page.evaluate(() => {
    window.__failWrites = false;
    window.dispatchEvent(new Event("pagehide"));
  });
  await expect
    .poll(() => page.evaluate(() => window.__writes.at(-1)), { timeout: 2000 })
    .toEqual({ name: "notas.md", text: "basex" });
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await page.evaluate(() => 1)).toBe(1);
  expect(await copyAll(page)).toBe("basex");
  expect(errors).toEqual([]);
});

test("12. flush sem arquivo vinculado não grava, não abre diálogo e não trava a página", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await page.keyboard.insertText("rascunho");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
  expect(await page.evaluate(() => 1)).toBe(1);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("");
  await expect(dialog(page)).toBeHidden();
  expect(errors).toEqual([]);
});
