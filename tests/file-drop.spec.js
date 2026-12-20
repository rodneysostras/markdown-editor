import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  openEditor,
  replaceDoc,
  readClipboard,
  installDropStub,
  disableFsa,
  dropFile,
  dropFiles,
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

async function copyAll(page) {
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  return readClipboard(page);
}

test("1. drop de notas.md abre o conteúdo no editor", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Nota\n\n**forte**");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# Nota\n\n**forte**");
  expect(await page.evaluate(() => window.__permissionRequests)).toBe(1);
  expect(errors).toEqual([]);
});

test("2. permissão já concedida não chama requestPermission", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await page.evaluate(() => {
    window.__permission = "granted";
  });
  await dropFile(page, "notas.md", "# Nota");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# Nota");
  expect(await page.evaluate(() => window.__permissionRequests)).toBe(0);
  expect(errors).toEqual([]);
});

test("3. dois arquivos mostram aviso e não abrem nada", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFiles(page, [
    { name: "a.md", content: "# A" },
    { name: "b.md", content: "# B" },
  ]);
  await expect(status(page)).toHaveText("Solte um arquivo por vez");
  await expect(page.locator(".cm-line")).toHaveText("");
  expect(errors).toEqual([]);
});

test("4. extensão inválida mostra aviso, mantém o doc e limpa o status após ~3s", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "original");
  await dropFile(page, "foto.png", "# x");
  await expect(status(page)).toHaveText("Só arquivos .md ou .markdown");
  expect(await copyAll(page)).toBe("original");
  await expect(status(page)).toHaveText("", { timeout: 4500 });
  expect(errors).toEqual([]);
});

test("5. permissão negada mostra aviso e não altera o doc", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await page.evaluate(() => {
    window.__requestResult = "denied";
  });
  await dropFile(page, "notas.md", "# Nota");
  await expect(status(page)).toHaveText("Permissão para salvar negada");
  await expect(page.locator(".cm-line")).toHaveText("");
  expect(await page.evaluate(() => window.__permissionRequests)).toBe(1);
  expect(errors).toEqual([]);
});

test("6. falha de leitura mostra aviso e mantém o doc após descartar", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "manter");
  await page.evaluate(() => {
    window.__failRead = true;
  });
  await dropFile(page, "notas.md", "# Nota");
  await expect(dialog(page)).toBeVisible();
  await page.locator("#unsaved-discard").click();
  await expect(status(page)).toHaveText("Não foi possível abrir o arquivo");
  expect(await copyAll(page)).toBe("manter");
  expect(errors).toEqual([]);
});

test("7. CRLF normaliza para LF ao abrir", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# a\r\n\r\nlinha");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# a\n\nlinha");
  expect(errors).toEqual([]);
});

test("8. diálogo aparece com conteúdo não salvo e Descartar abre o arquivo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  let downloads = 0;
  page.on("download", () => downloads++);
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator("#unsaved-title")).toHaveText("Salvar o conteúdo atual?");
  await expect(dialog(page).locator("p")).toHaveText("O conteúdo atual não está salvo em nenhum arquivo.");
  await page.locator("#unsaved-discard").click();
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# Arquivo");
  await page.waitForTimeout(200);
  expect(downloads).toBe(0);
  expect(errors).toEqual([]);
});

test("9. diálogo com Salvar baixa markdown.md e abre o arquivo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(dialog(page)).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#unsaved-save").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("markdown.md");
  expect(await readFile(await download.path(), "utf8")).toBe("texto atual");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# Arquivo");
  expect(errors).toEqual([]);
});

test("10. Esc fecha o diálogo e cancela a abertura", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  let downloads = 0;
  page.on("download", () => downloads++);
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  expect(await copyAll(page)).toBe("texto atual");
  expect(await page.evaluate(() => window.__permissionRequests)).toBe(0);
  await page.waitForTimeout(200);
  expect(downloads).toBe(0);
  expect(errors).toEqual([]);
});

test("10b. Cancelar no diálogo mantém o documento e não abre o arquivo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  let downloads = 0;
  page.on("download", () => downloads++);
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator("#unsaved-cancel")).toHaveText("Cancelar");
  await expect(page.locator("#unsaved-save")).toHaveText("Salvar (.md)");
  await expect(page.locator("#unsaved-discard")).toHaveText("Abrir arquivo");
  await page.locator("#unsaved-cancel").click();
  await expect(dialog(page)).toBeHidden();
  await page.locator(".cm-content").click();
  expect(await copyAll(page)).toBe("texto atual");
  expect(await page.evaluate(() => window.__permissionRequests)).toBe(0);
  await page.waitForTimeout(200);
  expect(downloads).toBe(0);
  expect(errors).toEqual([]);
});

test("11. drop durante diálogo aberto é ignorado", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  await dropFile(page, "primeiro.md", "# Primeiro");
  await expect(dialog(page)).toBeVisible();
  await dropFile(page, "segundo.md", "# Segundo");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.locator("#unsaved-discard").click();
  await expect(status(page)).toHaveText("primeiro.md · Salvo");
  expect(await copyAll(page)).toBe("# Primeiro");
  expect(errors).toEqual([]);
});

test("12. sem diálogo quando já há arquivo vinculado", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Notas");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  let downloads = 0;
  page.on("download", () => downloads++);
  await dropFile(page, "outro.md", "# Outro");
  await expect(status(page)).toHaveText("outro.md · Salvo");
  expect(await copyAll(page)).toBe("# Outro");
  await expect(dialog(page)).toBeHidden();
  await page.waitForTimeout(200);
  expect(downloads).toBe(0);
  expect(errors).toEqual([]);
});

test("13. fallback sem FSA abre somente leitura e não grava", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "nota.markdown", "# RO");
  await expect(status(page)).toHaveText("nota.markdown · Somente leitura");
  await page.keyboard.insertText("x");
  expect(await copyAll(page)).not.toBe("# RO");
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("nota.markdown · Somente leitura");
  expect(errors).toEqual([]);
});

test("14. fallback somente leitura sem edição troca sem diálogo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "notas.md", "# RO");
  await expect(status(page)).toHaveText("notas.md · Somente leitura");
  await dropFile(page, "outro.md", "# Outro");
  await expect(dialog(page)).toBeHidden();
  await expect(status(page)).toHaveText("outro.md · Somente leitura");
  expect(await copyAll(page)).toBe("# Outro");
  expect(errors).toEqual([]);
});

test("14b. fallback somente leitura editado pergunta e Salvar baixa a edição", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await disableFsa(page);
  await dropFile(page, "notas.md", "# RO");
  await expect(status(page)).toHaveText("notas.md · Somente leitura");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("!");
  await dropFile(page, "outro.md", "# Outro");
  await expect(dialog(page)).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#unsaved-save").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("notas.md");
  expect(await readFile(await download.path(), "utf8")).toBe("# RO!");
  await expect(status(page)).toHaveText("outro.md · Somente leitura");
  expect(await copyAll(page)).toBe("# Outro");
  expect(errors).toEqual([]);
});

test("15. abrir arquivo zera o histórico e não dispara escrita", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  await page.keyboard.press("Control+Z");
  expect(await copyAll(page)).toBe("# Arquivo");
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__writes)).toEqual([]);
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});

test("17. rejeição de getAsFileSystemHandle mostra aviso e não quebra o próximo drop", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await page.evaluate(() => {
    window.__origGetHandle = DataTransferItem.prototype.getAsFileSystemHandle;
    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: () => Promise.reject(new Error("boom")),
    });
  });
  await dropFile(page, "notas.md", "# X");
  await expect(status(page)).toHaveText("Não foi possível abrir o arquivo");
  await expect(page.locator(".cm-line")).toHaveText("");
  expect(errors).toEqual([]);
  await page.evaluate(() => {
    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: window.__origGetHandle,
    });
  });
  await dropFile(page, "notas.md", "# X");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# X");
  expect(errors).toEqual([]);
});

test("16. drop de texto não é interceptado e o próximo drop de arquivo abre normalmente", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", "texto solto");
    document
      .querySelector(".cm-content")
      .dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(dialog(page)).toBeHidden();
  await expect(status(page)).toHaveText("");
  // Texto solto é inserido pelo CodeMirror como comportamento normal do editor.
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await dropFile(page, "notas.md", "# Arquivo");
  await expect(status(page)).toHaveText("notas.md · Salvo");
  expect(await copyAll(page)).toBe("# Arquivo");
  expect(errors).toEqual([]);
});
