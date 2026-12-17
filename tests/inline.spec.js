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

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

// x.png is a sample markdown image; serving it avoids a file:// load error in the console.
async function stubImage(page) {
  await page.route("**/x.png", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG_1X1 }));
}

async function setDoc(page, doc) {
  await replaceDoc(page, doc + "\n\nfim");
  await page.keyboard.press("Control+End");
}

test("inline básico renderizado sem marcadores", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, ["# Titulo", "", "**forte**", "", "*enfase*", "", "~~riscado~~", "", "`codigo`"].join("\n"));

  await expect(page.locator(".cm-heading.cm-h1")).toHaveCount(1);
  await expect(page.locator(".cm-heading.cm-h1")).toHaveText("Titulo");
  await expect(page.locator(".cm-strong")).toHaveText("forte");
  await expect(page.locator(".cm-em")).toHaveText("enfase");
  await expect(page.locator(".cm-strike")).toHaveText("riscado");
  await expect(page.locator(".cm-inline-code")).toHaveText("codigo");

  const rendered = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(rendered).not.toContain("**");
  expect(rendered).not.toContain("~~");
  expect(rendered).not.toContain("`");
  expect(rendered).not.toContain("# ");
  expect(errors).toEqual([]);
});

test("linha ativa revela fonte do heading e mantém estilo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, ["linha", "", "# Titulo", "", "**forte**"].join("\n"));

  await expect(line(page, 2)).toHaveClass(/cm-heading/);
  expect(await line(page, 2).textContent()).toBe("Titulo");
  expect(await line(page, 4).textContent()).toBe("forte");

  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  await expect(line(page, 2)).toHaveClass(/cm-heading/);
  await expect(line(page, 2)).toHaveClass(/cm-h1/);
  expect(await line(page, 2).textContent()).toBe("# Titulo");
  await expect(page.locator(".cm-heading.cm-h1")).toHaveCount(1);
  expect(await line(page, 4).textContent()).toBe("forte");
  await expect(line(page, 4).locator(".cm-strong")).toHaveText("forte");
  expect(errors).toEqual([]);
});

test("ênfase multi-linha revela nas duas linhas ao tocar o nó", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "**forte\ncontinua**");

  expect(await line(page, 0).textContent()).toBe("forte");
  expect(await line(page, 1).textContent()).toBe("continua");
  await expect(line(page, 0).locator(".cm-strong")).toHaveText("forte");
  await expect(line(page, 1).locator(".cm-strong")).toHaveText("continua");

  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");

  expect(await line(page, 0).textContent()).toContain("**forte");
  expect(await line(page, 1).textContent()).toContain("continua**");
  await expect(line(page, 0).locator(".cm-strong")).toHaveCount(1);
  await expect(line(page, 1).locator(".cm-strong")).toHaveCount(1);

  await page.keyboard.press("Control+End");
  expect(await line(page, 0).textContent()).toBe("forte");
  expect(await line(page, 1).textContent()).toBe("continua");
  expect(errors).toEqual([]);
});

test("links, autolink e URL solta", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(
    page,
    ["[texto](https://ex.com)", "[texto][ref]", "[ref]", "https://auto.example", "<https://x.com>"].join("\n"),
  );

  expect(await line(page, 0).textContent()).toBe("texto");
  expect(await line(page, 0).textContent()).not.toContain("ex.com");
  await expect(line(page, 0).locator(".cm-link")).toHaveText("texto");

  expect(await line(page, 1).textContent()).toBe("texto");
  await expect(line(page, 1).locator(".cm-link")).toHaveText("texto");

  expect(await line(page, 2).textContent()).toBe("[ref]");

  expect(await line(page, 3).textContent()).toBe("https://auto.example");
  await expect(line(page, 3).locator(".cm-link")).toHaveText("https://auto.example");

  expect(await line(page, 4).textContent()).toBe("https://x.com");
  await expect(line(page, 4).locator(".cm-link")).toHaveText("https://x.com");

  await page.keyboard.press("Control+Home");
  expect(await line(page, 0).textContent()).toBe("[texto](https://ex.com)");
  expect(await line(page, 1).textContent()).toBe("texto");

  await page.keyboard.press("ArrowDown");
  expect(await line(page, 0).textContent()).toBe("texto");
  expect(await line(page, 1).textContent()).toBe("[texto][ref]");
  expect(errors).toEqual([]);
});

test("imagem renderiza widget e revela literal na linha ativa", async ({ page }) => {
  const errors = collectErrors(page);
  await stubImage(page);
  await openEditor(page);
  await setDoc(page, "![alt](x.png)");

  const image = page.locator("img.cm-image");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("src", "x.png");
  await expect(image).toHaveAttribute("alt", "alt");

  await page.keyboard.press("Control+Home");
  await expect(page.locator("img.cm-image")).toHaveCount(0);
  expect(await line(page, 0).textContent()).toBe("![alt](x.png)");
  expect(errors).toEqual([]);
});

test("sintaxe incompleta permanece literal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const doc = ["**aberto", "*solto", "`sem-fim", "[texto]("].join("\n");
  await setDoc(page, doc);

  await expect(page.locator(".cm-strong")).toHaveCount(0);
  await expect(page.locator(".cm-em")).toHaveCount(0);
  await expect(page.locator(".cm-inline-code")).toHaveCount(0);
  await expect(page.locator(".cm-link")).toHaveCount(0);
  for (let i = 0; i < 4; i++) {
    expect(await line(page, i).textContent()).toBe(doc.split("\n")[i]);
  }
  expect(errors).toEqual([]);
});

test("heading setext permanece literal", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await setDoc(page, "Titulo\n===");

  const rendered = (await page.locator(".cm-line").allTextContents()).join("\n");
  expect(rendered).toContain("===");
  await expect(page.locator(".cm-heading")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("copiar após render devolve o markdown original exato", async ({ page }) => {
  const errors = collectErrors(page);
  await stubImage(page);
  await openEditor(page);
  const text = [
    "# Titulo",
    "",
    "**forte** e *enfase* e ~~riscado~~ e `codigo`",
    "",
    "[texto](https://ex.com) ![alt](x.png) <https://x.com>",
    "",
    "fim",
  ].join("\n");
  await replaceDoc(page, text);
  await page.keyboard.press("Control+End");

  await expect(page.locator(".cm-heading.cm-h1")).toHaveText("Titulo");
  expect(await line(page, 2).textContent()).toBe("forte e enfase e riscado e codigo");

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  expect(errors).toEqual([]);
});
