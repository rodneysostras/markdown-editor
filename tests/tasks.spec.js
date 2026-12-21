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

const toggleTasks = (page) => page.getByRole("button", { name: "Tarefas" });
const tasks = (page) => page.locator("#tasks");
const scroller = (page) => page.locator(".cm-scroller");
const renderedText = async (page) => (await page.locator(".cm-line").allTextContents()).join("\n");
const headingLine = (page, text) =>
  page.locator(".cm-line.cm-heading").filter({ hasText: new RegExp(`^${text}$`) });

function filler(prefix, count) {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}.`);
}

const settle = (page) => page.waitForTimeout(350);
const centerX = async (locator) => {
  const box = await locator.boundingBox();
  return box.x + box.width / 2;
};
const editorMargins = (page) =>
  page.locator("#editor").evaluate((el) => {
    const style = getComputedStyle(el);
    return { left: style.marginLeft, right: style.marginRight };
  });
const noHorizontalScroll = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const expectBox = async (locator, left, right) => {
  const box = await locator.boundingBox();
  expect(Math.abs(box.x - left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - right)).toBeLessThanOrEqual(2);
};

function taskRow(page, label) {
  return page
    .locator("#tasks .tasks-task")
    .filter({ has: page.getByRole("button", { name: label, exact: true }) });
}

function taskCheckbox(page, label) {
  return taskRow(page, label).locator("input.tasks-checkbox");
}

async function copyViaButton(page) {
  const button = page.locator("#copy");
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  await button.click();
  await expect(button).toHaveText("Copiado");
  const text = await readClipboard(page);
  await expect(button).toHaveText("Copiar markdown", { timeout: 3000 });
  return text;
}

async function tasksShape(page) {
  return page.evaluate(() => {
    const root = document.querySelector("#tasks > ul.outline-tree");
    if (!root) return null;
    const node = (li) => {
      if (li.classList.contains("tasks-task")) {
        const button = li.querySelector(".tasks-row > button.tasks-item");
        const input = li.querySelector(".tasks-row > input.tasks-checkbox");
        return {
          type: "task",
          label: button ? button.textContent : null,
          pos: button ? button.dataset.pos : null,
          checkboxPos: input ? input.dataset.pos : null,
          checked: input ? input.checked : null,
        };
      }
      if (li.classList.contains("tasks-section")) {
        const button = li.querySelector(":scope > button.tasks-heading");
        const nested = li.querySelector(":scope > ul.outline-tree");
        return {
          type: "section",
          label: button ? button.textContent : null,
          pos: button ? button.dataset.pos : null,
          children: nested ? [...nested.children].map(node) : [],
        };
      }
      return { type: "unknown" };
    };
    return [...root.children].map(node);
  });
}

test("1. tarefas oculto por padrão e árvore hierárquica", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = [
    "# Projeto",
    "- [ ] Revisar issue",
    "## Fase 1",
    "- [ ] Testar API",
    "# Sem tarefas",
    "## Também vazia",
    "# Outro",
    "- [x] Fazer deploy",
  ].join("\n");
  await replaceDoc(page, text);
  const nav = tasks(page);
  const button = toggleTasks(page);

  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toHaveAttribute("aria-controls", "tasks");
  await expect(nav).toBeAttached();
  await expect(nav).toHaveAttribute("aria-hidden", "true");
  await expect(nav).toHaveAttribute("inert", "");
  await expect(nav).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#tasks .tasks-item:visible")).toHaveCount(0);

  await button.click();
  await expect(nav).toBeVisible();
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(nav).toHaveAttribute("aria-hidden", "false");
  expect(await nav.getAttribute("inert")).toBeNull();

  expect(await tasksShape(page)).toEqual([
    {
      type: "section",
      label: "Projeto",
      pos: String(text.indexOf("# Projeto")),
      children: [
        {
          type: "task",
          label: "Revisar issue",
          pos: String(text.indexOf("[ ] Revisar")),
          checkboxPos: String(text.indexOf("[ ] Revisar")),
          checked: false,
        },
        {
          type: "section",
          label: "Fase 1",
          pos: String(text.indexOf("## Fase 1")),
          children: [
            {
              type: "task",
              label: "Testar API",
              pos: String(text.indexOf("[ ] Testar")),
              checkboxPos: String(text.indexOf("[ ] Testar")),
              checked: false,
            },
          ],
        },
      ],
    },
    {
      type: "section",
      label: "Outro",
      pos: String(text.indexOf("# Outro")),
      children: [
        {
          type: "task",
          label: "Fazer deploy",
          pos: String(text.indexOf("[x] Fazer")),
          checkboxPos: String(text.indexOf("[x] Fazer")),
          checked: true,
        },
      ],
    },
  ]);
  await expect(nav.locator(".tasks-item")).toHaveText(["Revisar issue", "Testar API", "Fazer deploy"]);
  expect(errors).toEqual([]);
});

test("2. rótulos, estados e casos de borda", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = [
    "- [ ] solta",
    "",
    "- [ ] **Forte** e `código` [link](https://x.com)",
    "- [x] concluída",
    "- [X] maiúscula",
    "- [ ]",
    "",
    "## <img src=x onerror=alert(1)>",
    "- [ ] sob heading",
    "",
    "```text",
    "- [ ] dentro da cerca",
    "```",
    "",
    "| A | B |",
    "| --- | --- |",
    "| - [ ] célula | x |",
    "",
    "1. [ ] ordenada",
  ].join("\n");
  await replaceDoc(page, text);
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav).toBeVisible();

  const rows = await nav.locator(".tasks-task").evaluateAll((items) =>
    items.map((li) => ({
      label: li.querySelector("button.tasks-item")?.textContent,
      checked: li.querySelector("input.tasks-checkbox")?.checked,
      pos: li.querySelector("button.tasks-item")?.dataset.pos,
      checkboxPos: li.querySelector("input.tasks-checkbox")?.dataset.pos,
    })),
  );
  expect(rows.map((row) => row.label)).toEqual([
    "solta",
    "Forte e código link",
    "concluída",
    "maiúscula",
    "sob heading",
    "ordenada",
  ]);
  expect(rows.map((row) => row.checked)).toEqual([false, false, true, true, false, false]);
  expect(rows[0].pos).toBe(String(text.indexOf("[ ] solta")));
  expect(rows[0].checkboxPos).toBe(String(text.indexOf("[ ] solta")));
  expect(rows[1].pos).toBe(String(text.indexOf("[ ] **Forte**")));
  expect(rows[2].pos).toBe(String(text.indexOf("[x] concluída")));
  expect(rows[3].pos).toBe(String(text.indexOf("[X] maiúscula")));
  expect(rows[4].pos).toBe(String(text.indexOf("[ ] sob heading")));
  expect(rows[5].pos).toBe(String(text.indexOf("[ ] ordenada")));

  await expect(nav.locator(".tasks-heading")).toHaveText(["<img src=x onerror=alert(1)>"]);
  await expect(nav.locator("img")).toHaveCount(0);
  expect(await nav.textContent()).toContain("<img src=x onerror=alert(1)>");
  const allLabels = (await nav.locator(".tasks-item").allTextContents()).join("\n");
  expect(allLabels).not.toContain("dentro da cerca");
  expect(allLabels).not.toContain("célula");
  const shape = await tasksShape(page);
  expect(shape).toHaveLength(5);
  expect(shape.slice(0, 4).map((entry) => [entry.type, entry.label, entry.checked])).toEqual([
    ["task", "solta", false],
    ["task", "Forte e código link", false],
    ["task", "concluída", true],
    ["task", "maiúscula", true],
  ]);
  expect(shape[4]).toMatchObject({ type: "section", label: "<img src=x onerror=alert(1)>" });
  expect(shape[4].children).toEqual([
    {
      type: "task",
      label: "sob heading",
      pos: String(text.indexOf("[ ] sob heading")),
      checkboxPos: String(text.indexOf("[ ] sob heading")),
      checked: false,
    },
    {
      type: "task",
      label: "ordenada",
      pos: String(text.indexOf("[ ] ordenada")),
      checkboxPos: String(text.indexOf("[ ] ordenada")),
      checked: false,
    },
  ]);
  expect(await copyViaButton(page)).toBe(text);
  expect(errors).toEqual([]);
});

test("3. atualização ao vivo ao digitar, desfazer e texto sem task", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# A\n- [ ] um");
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["um"]);
  const firstText = "# A\n- [ ] um";
  const secondText = `${firstText}\n- [ ] dois`;

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(650);
  await page.keyboard.insertText("\n- [ ] dois");
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(nav.locator(".tasks-item")).toHaveText(["um", "dois"]);
  expect(await tasksShape(page)).toEqual([
    {
      type: "section",
      label: "A",
      pos: String(firstText.indexOf("# A")),
      children: [
        {
          type: "task",
          label: "um",
          pos: String(firstText.indexOf("[ ] um")),
          checkboxPos: String(firstText.indexOf("[ ] um")),
          checked: false,
        },
        {
          type: "task",
          label: "dois",
          pos: String(secondText.indexOf("[ ] dois")),
          checkboxPos: String(secondText.indexOf("[ ] dois")),
          checked: false,
        },
      ],
    },
  ]);

  await page.keyboard.press("Control+Z");
  await expect(nav.locator(".tasks-item")).toHaveText(["um"]);
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(650);
  await page.keyboard.insertText("\n\ntexto sem título");
  await expect(nav.locator(".tasks-item")).toHaveText(["um"]);
  expect(errors).toEqual([]);
});

test("4. vazio ↔ tasks e abertura por drop", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".outline-empty")).toHaveText("Sem tarefas");
  await expect(nav.locator(".tasks-task")).toHaveCount(0);
  await toggleTasks(page).click();
  await expect(nav).toBeHidden();

  await page.locator(".cm-content").click();
  await replaceDoc(page, "# Nova\n- [ ] x");
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["x"]);

  await installDropStub(page);
  await dropFile(page, "notas.md", "# Abrir\n- [ ] fazer\n## Sub\n- [x] feito");
  const dialog = page.locator("#unsaved-dialog");
  await expect(dialog).toBeVisible();
  await page.locator("#unsaved-discard").click();
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  await expect(nav).toHaveClass(/\bopen\b/);
  await expect(nav.locator(".outline-empty")).toHaveCount(0);
  await expect(nav.locator(".tasks-item")).toHaveText(["fazer", "feito"]);
  await expect(taskCheckbox(page, "fazer")).not.toBeChecked();
  await expect(taskCheckbox(page, "feito")).toBeChecked();
  const text = "# Abrir\n- [ ] fazer\n## Sub\n- [x] feito";
  expect(await tasksShape(page)).toEqual([
    {
      type: "section",
      label: "Abrir",
      pos: String(text.indexOf("# Abrir")),
      children: [
        {
          type: "task",
          label: "fazer",
          pos: String(text.indexOf("[ ] fazer")),
          checkboxPos: String(text.indexOf("[ ] fazer")),
          checked: false,
        },
        {
          type: "section",
          label: "Sub",
          pos: String(text.indexOf("## Sub")),
          children: [
            {
              type: "task",
              label: "feito",
              pos: String(text.indexOf("[x] feito")),
              checkboxPos: String(text.indexOf("[x] feito")),
              checked: true,
            },
          ],
        },
      ],
    },
  ]);
  expect(await copyViaButton(page)).toBe(text);
  expect(errors).toEqual([]);
});

test("5. alternar checkbox grava no markdown", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# A\n- [ ] a\n- [x] b\n- [ ] c\n\nfim");
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["a", "b", "c"]);
  await expect(taskCheckbox(page, "a")).not.toBeChecked();
  await expect(taskCheckbox(page, "b")).toBeChecked();
  await expect(taskCheckbox(page, "c")).not.toBeChecked();

  await taskCheckbox(page, "a").click();
  await expect(taskCheckbox(page, "a")).toBeChecked();
  expect(await copyViaButton(page)).toBe("# A\n- [x] a\n- [x] b\n- [ ] c\n\nfim");
  const rendered = await renderedText(page);
  expect(rendered).not.toMatch(/\[[ xX]\]/);
  expect(await page.evaluate(() => Boolean(document.activeElement.closest(".cm-editor")))).toBe(false);

  await taskCheckbox(page, "a").click();
  await expect(taskCheckbox(page, "a")).not.toBeChecked();
  expect(await copyViaButton(page)).toBe("# A\n- [ ] a\n- [x] b\n- [ ] c\n\nfim");

  await taskCheckbox(page, "b").click();
  await taskCheckbox(page, "c").click();
  await expect(taskCheckbox(page, "b")).not.toBeChecked();
  await expect(taskCheckbox(page, "c")).toBeChecked();
  expect(await copyViaButton(page)).toBe("# A\n- [ ] a\n- [ ] b\n- [x] c\n\nfim");
  expect(errors).toEqual([]);
});

test("5b. checkbox maior e arrastar tarefa reordena o markdown", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = "# A\n- [ ] um\n- [ ] dois\n- [ ] tres\n\nfim";
  await replaceDoc(page, text);
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["um", "dois", "tres"]);

  const boxStyle = await taskCheckbox(page, "um").evaluate((el) => {
    const s = getComputedStyle(el);
    return { width: s.width, height: s.height, appearance: s.appearance, radius: s.borderRadius };
  });
  expect(boxStyle).toEqual({
    width: "20px",
    height: "20px",
    appearance: "none",
    radius: "4px",
  });

  const handle = taskRow(page, "um").locator(".tasks-drag-handle");
  expect(await handle.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await taskRow(page, "um").hover();
  await expect
    .poll(() => handle.evaluate((el) => getComputedStyle(el).opacity))
    .toBe("0.35");

  await taskRow(page, "tres")
    .locator(".tasks-drag-handle")
    .dragTo(taskRow(page, "um"), { targetPosition: { x: 40, y: 2 } });
  await expect(nav.locator(".tasks-item")).toHaveText(["tres", "um", "dois"]);
  expect(await copyViaButton(page)).toBe("# A\n- [ ] tres\n- [ ] um\n- [ ] dois\n\nfim");

  const target = taskRow(page, "dois");
  const targetBox = await target.boundingBox();
  await taskRow(page, "tres")
    .locator(".tasks-drag-handle")
    .dragTo(target, { targetPosition: { x: 40, y: targetBox.height - 2 } });
  await expect(nav.locator(".tasks-item")).toHaveText(["um", "dois", "tres"]);
  expect(await copyViaButton(page)).toBe(text);
  expect(errors).toEqual([]);
});

test("5c. checkbox e alça ficam centralizados quando o texto quebra em várias linhas", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const label = Array.from({ length: 24 }, (_, i) => `palavra${i + 1}`).join(" ");
  await replaceDoc(page, `- [ ] ${label}`);
  await toggleTasks(page).click();
  const row = tasks(page).locator(".tasks-row").first();
  const item = row.locator("button.tasks-item");
  const checkbox = row.locator("input.tasks-checkbox");
  const handle = row.locator(".tasks-drag-handle");
  expect((await item.boundingBox()).height).toBeGreaterThan(40);
  const centerY = (box) => box.y + box.height / 2;
  const rowBox = await row.boundingBox();
  const itemBox = await item.boundingBox();
  const checkboxBox = await checkbox.boundingBox();
  const handleBox = await handle.boundingBox();
  expect(Math.abs(centerY(checkboxBox) - centerY(rowBox))).toBeLessThanOrEqual(1.5);
  expect(Math.abs(centerY(handleBox) - centerY(rowBox))).toBeLessThanOrEqual(1.5);
  expect(Math.abs(centerY(checkboxBox) - centerY(itemBox))).toBeLessThanOrEqual(1.5);
  expect(errors).toEqual([]);
});

test("6. foco permanece no checkbox e sequência sem refocar o editor", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  const text = "# A\n- [ ] um\n- [ ] dois\n- [ ] tres\n\nfim";
  await replaceDoc(page, text);
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["um", "dois", "tres"]);

  const activePos = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return {
        isCheckbox: Boolean(el && el.matches && el.matches("input.tasks-checkbox")),
        inTasks: Boolean(el && el.closest && el.closest("#tasks")),
        inEditor: Boolean(el && el.closest && el.closest(".cm-editor")),
        pos: el && el.dataset ? el.dataset.pos : null,
      };
    });
  const posUm = String(text.indexOf("[ ] um"));
  const posDois = String(text.indexOf("[ ] dois"));
  const posTres = String(text.indexOf("[ ] tres"));

  await taskCheckbox(page, "um").click();
  expect(await activePos()).toEqual({ isCheckbox: true, inTasks: true, inEditor: false, pos: posUm });

  await taskCheckbox(page, "dois").click();
  expect(await activePos()).toEqual({ isCheckbox: true, inTasks: true, inEditor: false, pos: posDois });

  await taskCheckbox(page, "tres").click();
  expect(await activePos()).toEqual({ isCheckbox: true, inTasks: true, inEditor: false, pos: posTres });

  await expect(nav).toHaveClass(/\bopen\b/);
  expect(await copyViaButton(page)).toBe("# A\n- [x] um\n- [x] dois\n- [x] tres\n\nfim");

  const lines = await page.evaluate(() =>
    [...document.querySelectorAll(".cm-editor .cm-line")].map((line) => ({
      text: line.textContent,
      checkboxes: [...line.querySelectorAll("input.cm-task-checkbox")].map((input) => input.checked),
    })),
  );
  expect(lines.some((line) => /\[[ xX]\]/.test(line.text))).toBe(false);
  for (const label of ["um", "dois", "tres"]) {
    const line = lines.find((entry) => entry.text.trim() === label);
    expect(line).toBeTruthy();
    expect(line.checkboxes).toEqual([true]);
  }
  expect(errors).toEqual([]);
});

test("7. undo, auto-save e Ctrl+S refletem alternância do drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "notas.md", "# A\n- [ ] a\n\nfim");
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["a"]);

  await taskCheckbox(page, "a").click();
  await expect.poll(() => page.evaluate(() => window.__writes.at(-1) ?? null)).toEqual({
    name: "notas.md",
    text: "# A\n- [x] a\n\nfim",
  });

  await taskCheckbox(page, "a").click();
  await expect.poll(() => page.evaluate(() => window.__writes.at(-1) ?? null)).toEqual({
    name: "notas.md",
    text: "# A\n- [ ] a\n\nfim",
  });

  await page.locator(".cm-content").focus();
  await page.keyboard.press("Control+Z");
  await expect.poll(() => page.locator("#tasks .tasks-checkbox").first().isChecked()).toBe(true);
  expect(await copyViaButton(page)).toBe("# A\n- [x] a\n\nfim");

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(650);
  await page.keyboard.insertText("\n\nfim 2");
  const finalText = "# A\n- [x] a\n\nfim\n\nfim 2";
  await page.keyboard.press("Control+S");
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  await expect.poll(() => page.evaluate(() => window.__writes.at(-1)?.text ?? null)).toBe(finalText);
  const inline = page.locator(".cm-editor input.cm-task-checkbox");
  await expect(inline).toHaveCount(1);
  await expect(inline).toBeChecked();
  expect(errors).toEqual([]);
});

test("7b. toggle inline do editor reflete no drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  await replaceDoc(page, "# A\n- [ ] a\n- [x] b\n\nfim");
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav.locator(".tasks-item")).toHaveText(["a", "b"]);
  await expect(taskCheckbox(page, "a")).not.toBeChecked();
  await expect(taskCheckbox(page, "b")).toBeChecked();

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  const inline = page.locator(".cm-editor input.cm-task-checkbox");
  await expect(inline).toHaveCount(2);
  await inline.first().click();
  await expect.poll(() => taskCheckbox(page, "a").isChecked()).toBe(true);
  await expect(taskCheckbox(page, "b")).toBeChecked();

  await page.keyboard.press("Control+Z");
  await expect.poll(() => taskCheckbox(page, "a").isChecked()).toBe(false);
  await expect(taskCheckbox(page, "b")).toBeChecked();
  expect(errors).toEqual([]);
});

test("9. clicar em texto/heading rola sem mover cursor nem roubar foco", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  const parts = [
    "# Começo",
    ...filler("Linha longa de enchimento número", 30),
    "## Alvo",
    ...filler("Parágrafo depois do alvo número", 10),
    "- [ ] Tarefa alvo",
    ...filler("Parágrafo final número", 20),
  ];
  const text = parts.join("\n\n");
  await replaceDoc(page, text);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  const nav = tasks(page);
  await toggleTasks(page).click();
  await expect(nav).toHaveClass(/\bopen\b/);
  const sc = scroller(page);
  const before = await sc.evaluate((el) => el.scrollTop);
  expect(before).toBeGreaterThan(0);

  const taskButton = nav.locator("button.tasks-item").filter({ hasText: /^Tarefa alvo$/ });
  await taskButton.click();
  await expect.poll(() => sc.evaluate((el) => el.scrollTop)).toBeLessThan(before);
  const taskScroll = await sc.evaluate((el) => el.scrollTop);
  expect(taskScroll).toBeGreaterThan(0);
  const taskLine = page.locator(".cm-line").filter({ hasText: "Tarefa alvo" });
  await expect(taskLine).toBeVisible();
  await expect(taskLine).toContainText("Tarefa alvo");
  expect(await taskLine.textContent()).not.toContain("[ ]");
  const scrollerBox = await sc.boundingBox();
  let targetBox = await taskLine.boundingBox();
  expect(targetBox.y - scrollerBox.y).toBeGreaterThanOrEqual(-10);
  expect(targetBox.y - scrollerBox.y).toBeLessThanOrEqual(140);
  await expect(nav).toHaveClass(/\bopen\b/);
  let active = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      isTask: Boolean(el && el.matches && el.matches("button.tasks-item")),
      inTasks: Boolean(el && el.closest && el.closest("#tasks")),
      inEditor: Boolean(el && el.closest && el.closest(".cm-editor")),
    };
  });
  expect(active).toEqual({ isTask: true, inTasks: true, inEditor: false });
  expect(await renderedText(page)).not.toMatch(/^#{1,6} /m);
  expect(await renderedText(page)).not.toMatch(/\[[ xX]\]/);

  const headingButton = nav.locator("button.tasks-heading").filter({ hasText: /^Alvo$/ });
  await headingButton.click();
  await expect.poll(() => sc.evaluate((el) => el.scrollTop)).toBeLessThan(taskScroll);
  const target = headingLine(page, "Alvo");
  await expect(target).toBeVisible();
  expect(await target.textContent()).toBe("Alvo");
  const headingBox = await target.boundingBox();
  expect(headingBox.y - scrollerBox.y).toBeGreaterThanOrEqual(-10);
  expect(headingBox.y - scrollerBox.y).toBeLessThanOrEqual(140);
  await expect(nav).toHaveClass(/\bopen\b/);
  active = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      isHeading: Boolean(el && el.matches && el.matches("button.tasks-heading")),
      inTasks: Boolean(el && el.closest && el.closest("#tasks")),
      inEditor: Boolean(el && el.closest && el.closest(".cm-editor")),
    };
  });
  expect(active).toEqual({ isHeading: true, inTasks: true, inEditor: false });
  const rendered = await page.locator(".cm-line").allTextContents();
  expect(rendered.some((line) => /^#{1,6} /.test(line))).toBe(false);
  expect(rendered.some((line) => /\[[ xX]\]/.test(line))).toBe(false);
  expect(await copyViaButton(page)).toBe(text);

  await page.locator(".cm-content").focus();
  await page.keyboard.insertText("Z");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+C");
  expect(await readClipboard(page)).toBe(`${text}Z`);
  expect(errors).toEqual([]);
});

test("10. abrir tarefas tira foco do conteúdo e limpa preview; refocar restaura", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditor(page);
  const text = "# Título\n\n- [ ] tarefa\n\n**forte**";
  await replaceDoc(page, text);
  const heading = page.locator(".cm-line.cm-heading");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await expect(heading).toHaveText("# Título");

  await toggleTasks(page).click();
  await expect(tasks(page)).toBeVisible();
  expect(await page.evaluate(() => Boolean(document.activeElement.closest(".cm-editor")))).toBe(false);
  await expect(heading).toHaveText("Título");
  const clean = await renderedText(page);
  expect(clean).not.toContain("# Título");
  expect(clean).not.toContain("**forte**");
  expect(clean).not.toContain("[ ]");
  const taskLine = page.locator(".cm-line").filter({ hasText: "tarefa" });
  await expect(taskLine).toContainText("tarefa");
  await expect(taskLine.locator("input.cm-task-checkbox")).toHaveCount(1);
  await expect(page.locator(".cm-line .cm-task-checkbox")).toHaveCount(1);
  await expect(page.locator(".cm-strong")).toHaveText("forte");

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await expect(heading).toHaveText("# Título");
  expect(errors).toEqual([]);
});

test("11. topo direito mantém #copy e #tasks-toggle fora do drawer aberto", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await openEditor(page);
  const doc = "# Um\n\n- [ ] a";
  await installDropStub(page);
  await dropFile(page, "notas.md", doc);
  await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
  const nav = tasks(page);
  const toggleButton = toggleTasks(page);
  const copy = page.locator("#copy");
  const topRight = page.locator("#top-right");

  const header = page.locator("#topbar");
  const continueInHeader = async (locator, headerBox) => {
    const box = await locator.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(headerBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
    return box;
  };

  await expect(toggleButton).toBeVisible();
  await expect(copy).toBeVisible();
  let headerBox = await header.boundingBox();
  expect(Math.abs(headerBox.height - 48)).toBeLessThanOrEqual(1);
  expect(Math.abs(headerBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 1000)).toBeLessThanOrEqual(2);
  let toggleBox = await continueInHeader(toggleButton, headerBox);
  expect(Math.abs(toggleBox.width - 28)).toBeLessThanOrEqual(1);
  expect(Math.abs(toggleBox.height - 28)).toBeLessThanOrEqual(1);
  let copyBox = await continueInHeader(copy, headerBox);
  const topRightBox = await continueInHeader(topRight, headerBox);
  expect(Math.abs(topRightBox.x + topRightBox.width - (1000 - 16))).toBeLessThanOrEqual(2);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  const statusBox = await page.locator("#status").boundingBox();
  const outlineToggleBox = await page.locator("#outline-toggle").boundingBox();
  expect(statusBox.x).toBeGreaterThanOrEqual(outlineToggleBox.x + outlineToggleBox.width);
  expect(
    Math.abs(statusBox.y + statusBox.height / 2 - (outlineToggleBox.y + outlineToggleBox.height / 2)),
  ).toBeLessThanOrEqual(2);

  await toggleButton.click();
  await settle(page);
  await expect(nav).toBeVisible();
  const navBox = await nav.boundingBox();
  expect(Math.abs(navBox.x - 740)).toBeLessThanOrEqual(2);
  expect(Math.abs(navBox.x + navBox.width - 1000)).toBeLessThanOrEqual(2);
  expect(Math.abs(navBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(navBox.y + navBox.height - 900)).toBeLessThanOrEqual(2);
  const firstTaskItem = await nav.locator(".tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);
  const editorBox = await page.locator("#editor").boundingBox();
  headerBox = await header.boundingBox();
  expect(Math.abs(headerBox.x - editorBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - editorBox.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 740)).toBeLessThanOrEqual(2);
  toggleBox = await continueInHeader(toggleButton, headerBox);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  await expect(copy).toBeVisible();
  copyBox = await continueInHeader(copy, headerBox);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(48);
  const openedTopRight = await continueInHeader(topRight, headerBox);
  expect(Math.abs(openedTopRight.x + openedTopRight.width - (740 - 16))).toBeLessThanOrEqual(2);
  expect(await noHorizontalScroll(page)).toBe(true);

  await toggleButton.click();
  await settle(page);
  await expect(nav).toBeHidden();
  headerBox = await header.boundingBox();
  expect(Math.abs(headerBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 1000)).toBeLessThanOrEqual(2);
  toggleBox = await continueInHeader(toggleButton, headerBox);
  copyBox = await continueInHeader(copy, headerBox);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(Math.abs(toggleBox.x + toggleBox.width - (1000 - 16))).toBeLessThanOrEqual(2);
  const closedTopRight = await continueInHeader(topRight, headerBox);
  expect(Math.abs(closedTopRight.x - topRightBox.x)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("12. layout largo 1440px mantém a coluna centralizada com qualquer combinação", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const content = page.locator(".cm-content");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");

  const expectWideColumn = async () => {
    const box = await content.boundingBox();
    expect(Math.abs(box.width - 820)).toBeLessThanOrEqual(2);
    expect(Math.abs((await centerX(content)) - 720)).toBeLessThanOrEqual(2);
    expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
    expect(await noHorizontalScroll(page)).toBe(true);
  };

  await expect(outlineNav).toBeHidden();
  await expect(tasksNav).toBeHidden();
  await expectWideColumn();

  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(tasksNav).toBeHidden();
  await expectBox(outlineNav, 0, 260);
  await expectWideColumn();
  let box = await content.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(260);

  await outlineToggle.click();
  await settle(page);
  await tasksToggle.click();
  await settle(page);
  await expect(outlineNav).toBeHidden();
  await expect(tasksNav).toBeVisible();
  await expectBox(tasksNav, 1180, 1440);
  await expectWideColumn();
  box = await content.boundingBox();
  expect(Math.abs(box.x - 310)).toBeLessThanOrEqual(2);
  expect(box.x + box.width).toBeLessThanOrEqual(1180);

  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(tasksNav).toBeVisible();
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 1180, 1440);
  await expectWideColumn();
  box = await content.boundingBox();
  expect(Math.abs(box.x - 310)).toBeLessThanOrEqual(2);
  expect(box.x).toBeGreaterThanOrEqual(260);
  expect(box.x + box.width).toBeLessThanOrEqual(1180);

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeHidden();
  await expect(outlineNav).toBeVisible();
  await expect(outlineNav).toHaveClass(/\bopen\b/);
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "true");
  await expect(tasksToggle).toHaveAttribute("aria-expanded", "false");
  expect(
    await page.locator("body").evaluate((el) => ({
      outline: el.classList.contains("outline-open"),
      tasks: el.classList.contains("tasks-open"),
    })),
  ).toEqual({ outline: true, tasks: false });
  await expectWideColumn();
  expect(errors).toEqual([]);
});

test("13. layout médio 1000px empurra simetricamente para cada drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const editor = page.locator("#editor");
  const content = page.locator(".cm-content");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);
  const copy = page.locator("#copy");

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeVisible();
  let editorBox = await editor.boundingBox();
  expect(Math.abs(editorBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(editorBox.width - 740)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "260px" });
  let contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 740)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 370)).toBeLessThanOrEqual(2);
  expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(740);
  await expectBox(tasksNav, 740, 1000);
  const navBox = await tasksNav.boundingBox();
  expect(Math.abs(navBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(navBox.y + navBox.height - 900)).toBeLessThanOrEqual(2);
  const firstTaskItem = await tasksNav.locator(".tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItem.y).toBeLessThan(48);
  let headerBox = await page.locator("#topbar").boundingBox();
  let toggleBox = await tasksToggle.boundingBox();
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  expect(Math.abs(headerBox.x - editorBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - editorBox.width)).toBeLessThanOrEqual(2);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  await expect(copy).toBeVisible();
  let copyBox = await copy.boundingBox();
  expect(copyBox.y).toBeGreaterThanOrEqual(0);
  expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(48);
  expect(copyBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(await noHorizontalScroll(page)).toBe(true);

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeHidden();
  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expectBox(outlineNav, 0, 260);
  editorBox = await editor.boundingBox();
  expect(Math.abs(editorBox.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(editorBox.width - 740)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "0px" });
  contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 740)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 630)).toBeLessThanOrEqual(2);
  expect(contentBox.x).toBeGreaterThanOrEqual(260);
  headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - 740)).toBeLessThanOrEqual(2);
  expect(await noHorizontalScroll(page)).toBe(true);

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeVisible();
  await expect(outlineNav).toBeVisible();
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 740, 1000);
  editorBox = await editor.boundingBox();
  expect(Math.abs(editorBox.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(editorBox.width - 480)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "260px" });
  contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 480)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 500)).toBeLessThanOrEqual(2);
  expect(contentBox.x).toBeGreaterThanOrEqual(260);
  expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(740);
  headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x - editorBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - editorBox.width)).toBeLessThanOrEqual(2);
  toggleBox = await tasksToggle.boundingBox();
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  await expect(copy).toBeVisible();
  copyBox = await copy.boundingBox();
  expect(copyBox.y).toBeGreaterThanOrEqual(0);
  expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(48);
  expect(copyBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("14. layout pequeno 760px usa drawers sobrepostos sem deslocar a coluna", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const editor = page.locator("#editor");
  const content = page.locator(".cm-content");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);

  let contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 380)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeVisible();
  await expectBox(tasksNav, 500, 760);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 380)).toBeLessThanOrEqual(2);
  let headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 500)).toBeLessThanOrEqual(2);
  let toggleBox = await tasksToggle.boundingBox();
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  const openNavBox = await tasksNav.boundingBox();
  expect(Math.abs(openNavBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(openNavBox.y + openNavBox.height - 900)).toBeLessThanOrEqual(2);
  let firstTaskItemBox = await tasksNav.locator(".tasks-item").first().boundingBox();
  expect(firstTaskItemBox.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItemBox.y).toBeLessThan(48);
  expect(await noHorizontalScroll(page)).toBe(true);

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeHidden();
  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await tasksToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(tasksNav).toBeVisible();
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 500, 760);
  for (const drawer of [outlineNav, tasksNav]) {
    const box = await drawer.boundingBox();
    expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height - 900)).toBeLessThanOrEqual(2);
  }
  expect((await outlineNav.locator(".outline-item").first().boundingBox()).y).toBeGreaterThanOrEqual(10);
  expect((await outlineNav.locator(".outline-item").first().boundingBox()).y).toBeLessThan(48);
  firstTaskItemBox = await tasksNav.locator(".tasks-item").first().boundingBox();
  expect(firstTaskItemBox.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItemBox.y).toBeLessThan(48);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  contentBox = await content.boundingBox();
  expect(Math.abs(contentBox.width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 380)).toBeLessThanOrEqual(2);
  headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.x + headerBox.width - 500)).toBeLessThanOrEqual(2);
  await expect(page.locator("#topbar")).toHaveClass(/compact/);
  const outlineToggleBox = await outlineToggle.boundingBox();
  expect(outlineToggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(outlineToggleBox.x + outlineToggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  expect(outlineToggleBox.y).toBeGreaterThanOrEqual(0);
  expect(outlineToggleBox.y + outlineToggleBox.height).toBeLessThanOrEqual(49);
  toggleBox = await tasksToggle.boundingBox();
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  expect(await noHorizontalScroll(page)).toBe(true);

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeHidden();
  await expect(outlineNav).toBeVisible();
  await expect(outlineNav).toHaveClass(/\bopen\b/);
  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeHidden();
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("15. redimensionar entre as faixas com ambos os drawers abertos converge", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const content = page.locator(".cm-content");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);

  await outlineToggle.click();
  await tasksToggle.click();
  await settle(page);

  const expectOpenDrawers = async () => {
    await expect(outlineNav).toBeVisible();
    await expect(tasksNav).toBeVisible();
    await expect(outlineNav).toHaveClass(/\bopen\b/);
    await expect(tasksNav).toHaveClass(/\bopen\b/);
    expect(
      await page.locator("body").evaluate((el) => ({
        outline: el.classList.contains("outline-open"),
        tasks: el.classList.contains("tasks-open"),
      })),
    ).toEqual({ outline: true, tasks: true });
    expect(await noHorizontalScroll(page)).toBe(true);
  };

  await expectOpenDrawers();
  expect(Math.abs((await content.boundingBox()).width - 820)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 720)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 1180, 1440);

  await page.setViewportSize({ width: 1000, height: 900 });
  await settle(page);
  await expectOpenDrawers();
  let editorBox = await page.locator("#editor").boundingBox();
  expect(Math.abs(editorBox.x - 260)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "260px", right: "260px" });
  expect(Math.abs((await content.boundingBox()).width - 480)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 500)).toBeLessThanOrEqual(2);
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 740, 1000);

  await page.setViewportSize({ width: 760, height: 900 });
  await settle(page);
  await expectOpenDrawers();
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  expect(Math.abs((await content.boundingBox()).width - 760)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 380)).toBeLessThanOrEqual(2);
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 500, 760);

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  await expectOpenDrawers();
  expect(Math.abs((await content.boundingBox()).width - 820)).toBeLessThanOrEqual(2);
  expect(Math.abs((await centerX(content)) - 720)).toBeLessThanOrEqual(2);
  expect(await editorMargins(page)).toEqual({ left: "0px", right: "0px" });
  await expectBox(outlineNav, 0, 260);
  await expectBox(tasksNav, 1180, 1440);
  expect(errors).toEqual([]);
});

test("16. Escape combinado fecha o drawer focado ou todos, sem interferir no diálogo", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);

  await outlineToggle.click();
  await tasksToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(tasksNav).toBeVisible();

  const taskItem = tasksNav.locator(".tasks-item").first();
  await taskItem.focus();
  await expect(taskItem).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(tasksNav).toBeHidden();
  await expect(outlineNav).toBeVisible();
  await expect(outlineNav).toHaveClass(/\bopen\b/);
  await expect(tasksToggle).toBeFocused();
  await expect(tasksToggle).toHaveAttribute("aria-expanded", "false");
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "true");

  const outlineItem = outlineNav.locator(".outline-item").first();
  await outlineItem.focus();
  await expect(outlineItem).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(outlineNav).toBeHidden();
  await expect(outlineToggle).toBeFocused();
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "false");
  await expect(tasksNav).toBeHidden();

  await outlineToggle.click();
  await tasksToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(tasksNav).toBeVisible();
  const copy = page.locator("#copy");
  await copy.focus();
  await expect(copy).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(outlineNav).toBeHidden();
  await expect(tasksNav).toBeHidden();
  await expect(copy).toBeFocused();
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "false");
  await expect(tasksToggle).toHaveAttribute("aria-expanded", "false");

  await installDropStub(page);
  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await dropFile(page, "notas.md", "# Arquivo");
  const dialog = page.locator("#unsaved-dialog");
  await expect(dialog).toBeVisible();
  await expect(outlineNav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(outlineNav).toBeVisible();
  await expect(outlineNav).toHaveClass(/\bopen\b/);
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "true");
  await expect(tasksNav).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(outlineNav).toBeHidden();
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "false");
  expect(errors).toEqual([]);
});

test("17. Escape com apenas o índice aberto mantém foco no toggle", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await openEditor(page);
  await replaceDoc(page, "# Um");
  const outlineNav = page.locator("#outline");
  const outlineToggle = page.getByRole("button", { name: "Índice" });
  const tasksNav = tasks(page);

  await outlineToggle.click();
  await settle(page);
  await expect(outlineNav).toBeVisible();
  await expect(outlineNav).toHaveClass(/\bopen\b/);
  const headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - 740)).toBeLessThanOrEqual(2);
  expect(await outlineToggle.evaluate((el) => el.getBoundingClientRect().x)).toBeGreaterThanOrEqual(260);
  await expect(outlineToggle).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(outlineNav).toBeHidden();
  await expect(outlineNav).not.toHaveClass(/\bopen\b/);
  await expect(outlineToggle).toHaveAttribute("aria-expanded", "false");
  await expect(outlineToggle).toBeFocused();
  await expect(tasksNav).toBeHidden();
  expect(await page.locator("body").evaluate((el) => el.classList.contains("outline-open"))).toBe(false);
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("18. copiar com tarefas aberto em 1000px permanece clicável e copia o doc exato", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await openEditor(page);
  const text = "# Um\n\n- [ ] a\n\n**f**";
  await replaceDoc(page, text);
  const tasksNav = tasks(page);
  const tasksToggle = toggleTasks(page);
  const copy = page.locator("#copy");

  await tasksToggle.click();
  await settle(page);
  await expect(tasksNav).toBeVisible();
  await expect(copy).toBeVisible();
  const navBox = await tasksNav.boundingBox();
  expect(Math.abs(navBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(navBox.y + navBox.height - 900)).toBeLessThanOrEqual(2);
  const firstTaskItemBox = await tasksNav.locator(".tasks-item").first().boundingBox();
  expect(firstTaskItemBox.y).toBeGreaterThanOrEqual(10);
  expect(firstTaskItemBox.y).toBeLessThan(48);
  const editorBox = await page.locator("#editor").boundingBox();
  const headerBox = await page.locator("#topbar").boundingBox();
  expect(Math.abs(headerBox.x - editorBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(headerBox.width - editorBox.width)).toBeLessThanOrEqual(2);
  const copyBox = await copy.boundingBox();
  const toggleBox = await tasksToggle.boundingBox();
  expect(copyBox.y).toBeGreaterThanOrEqual(0);
  expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(48);
  expect(copyBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(toggleBox.x);
  expect(toggleBox.y).toBeGreaterThanOrEqual(0);
  expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(48);
  expect(toggleBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);

  await copy.click();
  await expect(copy).toHaveText("Copiado");
  expect(await readClipboard(page)).toBe(text);
  await expect(copy).toHaveText("Copiar markdown", { timeout: 3000 });
  await expect(tasksNav).toBeVisible();
  expect(errors).toEqual([]);
});
