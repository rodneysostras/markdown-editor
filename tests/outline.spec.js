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

const toggle = (page) => page.getByRole("button", { name: "Índice" });
const outline = (page) => page.locator("#outline");

async function copyAll(page) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  return readClipboard(page);
}

async function outlineShape(page) {
  return page.evaluate(() => {
    const root = document.querySelector("#outline > ul.outline-tree");
    if (!root) return null;
    const shape = (ul) =>
      [...ul.children].map((li) => {
        const button = li.querySelector(":scope > button.outline-item");
        const nested = li.querySelector(":scope > ul.outline-tree");
        return {
          label: button ? button.textContent : null,
          pos: button ? button.dataset.pos : null,
          children: nested ? shape(nested) : [],
        };
      });
    return shape(root);
  });
}

test("1. índice oculto por padrão", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await expect(toggle(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(toggle(page)).toHaveAttribute("aria-controls", "outline");
  const nav = outline(page);
  await expect(nav).toBeAttached();
  await expect(nav).toHaveAttribute("aria-hidden", "true");
  await expect(nav).not.toHaveClass(/open/);
  await expect(nav).toHaveAttribute("inert", "");
  await replaceDoc(page, "# Um");
  await expect(nav.locator(".outline-item")).toHaveCount(1);
  await expect(nav.locator(".outline-item")).toBeHidden();
  expect(errors).toEqual([]);
});

test("2. abrir/fechar e Escape", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n## Dois");
  const nav = outline(page);
  await toggle(page).click();
  await expect(nav).toBeVisible();
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(nav).toHaveAttribute("aria-hidden", "false");
  await expect(nav).not.toHaveAttribute("inert", /.*/);
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(nav).toHaveAttribute("inert", "");
  await expect(nav).toHaveAttribute("aria-hidden", "true");
  await expect(nav).not.toHaveClass(/\bopen\b/);
  await toggle(page).click();
  await expect(nav).toBeVisible();
  await expect(nav).toHaveClass(/\bopen\b/);
  expect(errors).toEqual([]);
});

test("3. hierarquia da árvore de títulos", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const lines = [
    "# Um",
    "## Dois",
    "### Três",
    "## Outro",
    "# Novo",
    "### Neto",
    "## Outro 2",
  ];
  const text = lines.join("\n");
  await replaceDoc(page, text);
  await toggle(page).click();
  const shape = await outlineShape(page);
  expect(shape).toEqual([
    {
      label: "Um",
      pos: String(text.indexOf("# Um")),
      children: [
        {
          label: "Dois",
          pos: String(text.indexOf("## Dois")),
          children: [{ label: "Três", pos: String(text.indexOf("### Três")), children: [] }],
        },
        {
          label: "Outro",
          pos: String(text.indexOf("## Outro")),
          children: [],
        },
      ],
    },
    {
      label: "Novo",
      pos: String(text.indexOf("# Novo")),
      children: [
        { label: "Neto", pos: String(text.indexOf("### Neto")), children: [] },
        { label: "Outro 2", pos: String(text.indexOf("## Outro 2")), children: [] },
      ],
    },
  ]);
  const positions = await page
    .locator("#outline button.outline-item")
    .evaluateAll((buttons) => buttons.map((b) => Number(b.dataset.pos)));
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(positions[0]).toBe(0);
  const rootClass = await page.locator("#outline > ul").getAttribute("class");
  expect(rootClass).toBe("outline-tree");
  expect(errors).toEqual([]);
});

test("4. rótulos limpos e seguros", async ({ page }) => {
  const errors = collectErrors(page);
  await page.route("**/x.png", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await openEditor(page);
  const lines = [
    "## **Negrito** e [link](https://x.com) ~~riscado~~",
    "### Use `código`",
    "#### ![alt da imagem](x.png) e <https://auto.example>",
    "## Fim ##",
    "##### [referência][ref]",
    "## <img src=x onerror=alert(1)>",
  ];
  const text = lines.join("\n");
  await replaceDoc(page, text);
  await toggle(page).click();
  await expect(page.locator("#outline .outline-item")).toHaveText([
    "Negrito e link riscado",
    "Use código",
    "alt da imagem e https://auto.example",
    "Fim",
    "referência",
    "<img src=x onerror=alert(1)>",
  ]);
  await expect(page.locator("#outline img")).toHaveCount(0);
  expect(await copyAll(page)).toBe(text);
  expect(errors).toEqual([]);
});

test("5. atualização ao vivo ao digitar e desfazer", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# Um");
  await toggle(page).click();
  const nav = outline(page);
  await expect(nav.locator(".outline-item")).toHaveText(["Um"]);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(650);
  await page.keyboard.insertText("\n\n## Dois");
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(nav.locator(".outline-item")).toHaveText(["Um", "Dois"]);
  const nesting = await outlineShape(page);
  expect(nesting[0].children.map((c) => c.label)).toEqual(["Dois"]);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Z");
  await expect(nav.locator(".outline-item")).toHaveText(["Um"]);
  expect(await copyAll(page)).toBe("# Um");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("\n\ntexto sem título");
  await expect(nav.locator(".outline-item")).toHaveText(["Um"]);
  expect(await copyAll(page)).toBe("# Um\n\ntexto sem título");
  expect(errors).toEqual([]);
});

test("6. alterna vazio e títulos", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const nav = outline(page);
  await toggle(page).click();
  await expect(nav.locator(".outline-empty")).toHaveText("Sem títulos");
  await expect(nav.locator(".outline-item")).toHaveCount(0);
  await toggle(page).click();
  await expect(nav).toBeHidden();
  await page.locator(".cm-content").click();
  await replaceDoc(page, "# Voltou");
  await toggle(page).click();
  await expect(nav.locator(".outline-item")).toHaveText(["Voltou"]);
  await expect(nav.locator(".outline-empty")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("7. cercas de código e Setext ficam fora", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = ["```", "# não é título", "```", "Título", "===", "##   ", "###", "# Real"].join("\n");
  await replaceDoc(page, text);
  await toggle(page).click();
  await expect(page.locator("#outline .outline-item")).toHaveText(["Real"]);
  expect(errors).toEqual([]);
});

test("8. abertura por arquivo atualiza o índice", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  const nav = outline(page);
  await toggle(page).click();
  await expect(nav.locator(".outline-empty")).toHaveText("Sem títulos");
  await dropFile(page, "notas.md", "# Abrir\n\n## Sub");
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(nav.locator(".outline-empty")).toHaveCount(0);
  await expect(nav.locator(".outline-item")).toHaveText(["Abrir", "Sub"]);
  const shape = await outlineShape(page);
  expect(shape).toHaveLength(1);
  expect(shape[0].label).toBe("Abrir");
  expect(shape[0].children.map((c) => c.label)).toEqual(["Sub"]);
  expect(errors).toEqual([]);
});

test("9. Escape não interfere no diálogo de conteúdo não salvo", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await replaceDoc(page, "texto atual");
  await dropFile(page, "notas.md", "# Arquivo");
  const dialog = page.locator("#unsaved-dialog");
  const nav = outline(page);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await copyAll(page)).toBe("texto atual");
  await expect(nav).toBeHidden();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await toggle(page).click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test("10. layout empurra o conteúdo em janela larga", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\nTexto curto.");
  await page.keyboard.press("Control+End");
  const content = page.locator(".cm-content");
  const nav = outline(page);
  const settle = () => page.waitForTimeout(300);
  const centerX = async (locator) => {
    const box = await locator.boundingBox();
    return box.x + box.width / 2;
  };

  await expect(nav).toBeHidden();
  let box = await content.boundingBox();
  expect(Math.abs(box.width - 820)).toBeLessThanOrEqual(2);
  expect(Math.abs(await centerX(content) - 720)).toBeLessThanOrEqual(2);

  await toggle(page).click();
  await settle();
  await expect(nav).toBeVisible();
  const navBox = await nav.boundingBox();
  expect(Math.abs(navBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(navBox.x + navBox.width - 260)).toBeLessThanOrEqual(2);
  box = await content.boundingBox();
  expect(Math.abs(box.width - 820)).toBeLessThanOrEqual(2);
  expect(Math.abs(await centerX(content) - 850)).toBeLessThanOrEqual(2);
  expect(box.x).toBeGreaterThanOrEqual(260);
  const editorBox = await page.locator("#editor").boundingBox();
  expect(Math.abs(editorBox.x - 260)).toBeLessThanOrEqual(2);
  expect(await page.locator("#editor").evaluate((el) => getComputedStyle(el).marginLeft)).toBe("260px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await toggle(page).click();
  await settle();
  await expect(nav).toBeHidden();
  expect(Math.abs(await centerX(content) - 720)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("11. layout divide o espaço em janela estreita", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\nTexto curto.");
  await page.keyboard.press("Control+End");
  const content = page.locator(".cm-content");
  const nav = outline(page);
  const settle = () => page.waitForTimeout(300);
  const centerX = async (locator) => {
    const box = await locator.boundingBox();
    return box.x + box.width / 2;
  };

  let box = await content.boundingBox();
  expect(Math.abs(box.width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs(await centerX(content) - 380)).toBeLessThanOrEqual(2);

  await toggle(page).click();
  await settle();
  await expect(nav).toBeVisible();
  const navBox = await nav.boundingBox();
  expect(Math.abs(navBox.x + navBox.width - 260)).toBeLessThanOrEqual(2);
  box = await content.boundingBox();
  expect(Math.abs(box.width - 500)).toBeLessThanOrEqual(3);
  expect(box.x).toBeGreaterThanOrEqual(260);
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(box.x + box.width).toBeLessThanOrEqual(760);
  expect(Math.abs(await centerX(content) - 510)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await toggle(page).click();
  await settle();
  await expect(nav).toBeHidden();
  box = await content.boundingBox();
  expect(Math.abs(box.width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs(await centerX(content) - 380)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

function filler(prefix, count) {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}.`);
}

const scroller = (page) => page.locator(".cm-scroller");
const headingLine = (page, text) =>
  page.locator(".cm-line.cm-heading").filter({ hasText: new RegExp(`^${text}$`) });

test("12. clicar num título rola sem mover o cursor", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  const parts = [
    "# Começo",
    ...filler("Linha longa de enchimento número", 30),
    "## Alvo",
    ...filler("Parágrafo depois do alvo número", 10),
    "### Fim do índice",
  ];
  const text = parts.join("\n\n");
  await replaceDoc(page, text);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await toggle(page).click();
  const nav = outline(page);
  await expect(nav).toHaveClass(/\bopen\b/);
  const sc = scroller(page);

  await nav.getByRole("button", { name: "Começo" }).click();
  // .cm-content tem padding-top de 56px; o CM alinha a linha ao topo do scroller (~60), não ao 0 literal.
  await expect.poll(() => sc.evaluate((el) => el.scrollTop)).toBeLessThan(100);
  await expect(headingLine(page, "Começo")).toBeVisible();

  await nav.getByRole("button", { name: "Alvo", exact: true }).click();
  await expect.poll(() => sc.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const target = headingLine(page, "Alvo");
  await expect(target).toBeVisible();
  expect(await target.textContent()).toBe("Alvo");
  const scrollerBox = await sc.boundingBox();
  const targetBox = await target.boundingBox();
  expect(targetBox.y - scrollerBox.y).toBeGreaterThanOrEqual(-10);
  expect(targetBox.y - scrollerBox.y).toBeLessThanOrEqual(140);
  await expect(nav).toHaveClass(/\bopen\b/);
  expect(await page.evaluate(() => Boolean(document.activeElement.closest(".cm-editor")))).toBe(true);
  await expect(target).toBeVisible();
  expect(await target.textContent()).toBe("Alvo");

  await page.keyboard.insertText("Z");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${text}Z`);
  expect(errors).toEqual([]);
});

test("13. clicar em título aninhado H3 rola até ele e preserva a cópia exata", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  const parts = [
    "# Topo",
    ...filler("Parágrafo do topo número", 30),
    "## Meio",
    ...filler("Parágrafo do meio número", 20),
    "### Fundo",
    ...filler("Parágrafo final número", 30),
  ];
  const text = parts.join("\n\n");
  await replaceDoc(page, text);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await toggle(page).click();
  const nav = outline(page);
  await expect(nav).toHaveClass(/\bopen\b/);
  const sc = scroller(page);

  await nav.getByRole("button", { name: "Fundo", exact: true }).click();
  await expect.poll(() => sc.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const target = headingLine(page, "Fundo");
  await expect(target).toBeVisible();
  expect(await target.textContent()).toBe("Fundo");
  const scrollerBox = await sc.boundingBox();
  const targetBox = await target.boundingBox();
  expect(targetBox.y - scrollerBox.y).toBeGreaterThanOrEqual(-10);
  expect(targetBox.y - scrollerBox.y).toBeLessThanOrEqual(140);
  await expect(nav).toHaveClass(/\bopen\b/);

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  await expect(nav).toHaveClass(/\bopen\b/);
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  expect(errors).toEqual([]);
});

test("14. viewport com .cm-scroller rolando e editor curto preenchendo a janela", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  const longText = ["# Longo", ...filler("Linha de enchimento número", 80)].join("\n\n");
  await replaceDoc(page, longText);
  const metrics = await page.evaluate(() => {
    const sc = document.querySelector(".cm-scroller");
    return { scrollHeight: sc.scrollHeight, clientHeight: sc.clientHeight, scrollY: window.scrollY };
  });
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  expect(metrics.scrollY).toBe(0);

  await page.locator(".cm-content").click();
  await replaceDoc(page, "oi");
  const editorHeight = await page.evaluate(() => {
    const editor = document.querySelector(".cm-editor");
    return { clientHeight: editor.clientHeight, innerHeight: window.innerHeight };
  });
  expect(editorHeight.clientHeight).toBeGreaterThanOrEqual(editorHeight.innerHeight - 2);
  expect(errors).toEqual([]);
});

test("15. item com data-pos inválido é ignorado sem erro nem mudança", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = ["# Um", ...filler("Parágrafo número", 6)].join("\n\n");
  await replaceDoc(page, text);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await toggle(page).click();
  const nav = outline(page);
  await expect(nav).toHaveClass(/\bopen\b/);
  const item = nav.locator(".outline-item").first();
  await page.evaluate(() => {
    document.querySelector("#outline .outline-item").dataset.pos = "999999";
  });
  await item.click();
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(item).toBeVisible();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(text);
  expect(await nav.locator(".outline-item").count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("16. Escape dentro do índice devolve foco ao botão e status fica visível com painel aberto", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# Um\n\n## Dois");
  const nav = outline(page);
  const status = page.locator("#status");
  await expect(status).toHaveText("notas.md · Salvo");
  const left = () => status.evaluate((el) => getComputedStyle(el).left);
  expect(await left()).toBe("52px");

  await toggle(page).click();
  await expect(nav).toBeVisible();
  await page.waitForTimeout(250);
  expect(await left()).toBe("272px");
  await expect(status).toBeVisible();
  const navBox = await nav.boundingBox();
  const statusBox = await status.boundingBox();
  expect(statusBox.x).toBeGreaterThanOrEqual(navBox.x + navBox.width);
  expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(1000);

  const item = nav.locator(".outline-item").first();
  await item.focus();
  await expect(item).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(toggle(page)).toBeFocused();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  expect(await left()).toBe("52px");

  await toggle(page).click();
  await expect(nav).toBeVisible();
  await toggle(page).click();
  await expect(nav).toBeHidden();
  await expect(toggle(page)).toBeFocused();
  await expect(status).toHaveText("notas.md · Salvo");
  expect(errors).toEqual([]);
});
