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
