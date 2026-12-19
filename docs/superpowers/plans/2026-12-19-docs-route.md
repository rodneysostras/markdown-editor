# Rota `#/docs.md` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open a static, frozen markdown guide at `#/docs.md` inside the existing CodeMirror editor, replacing the standalone `public/doc.html`.

**Architecture:** Add a hash route `docs.md` that loads a bundled markdown guide (`?raw`) into the current editor and switches CodeMirror to a frozen mode (`EditorState.readOnly` + `EditorView.editable(false)`). Decoration code treats read-only states as unfocused so the guide always renders fully; interactive widgets, task drawer, and drop handling respect the frozen state. Content is a plain markdown file adapted from the old standalone guide.

**Tech Stack:** Vite 8 (`?raw` import), CodeMirror 6 (`Compartment`, read-only facets), vanilla JS/DOM, Playwright E2E, Biome.

**Spec:** `docs/superpowers/specs/2026-12-19-docs-route-design.md`

## Global Constraints

- No new npm dependencies; no separate HTML/server/404/Vite rewrite for docs; route is `#/docs.md` only (exact hash).
- Guide content is bundled at build time via `?raw`; works over HTTP, `file://`, and offline; no runtime `fetch`, no external assets.
- Markdown source never mutated; copy/autosave/Ctrl+S semantics outside docs unchanged; shared links (`#/shared/...`) remain editable with `state.readOnly` save behavior unchanged.
- Frozen mode: no typing/paste/undo, no inline or drawer checkbox toggle, no click-to-reveal source on code/Mermaid/table/alert, no active-line raw source; outline, scrolling, text selection and copy continue to work.
- `state.frozen` is separate from `state.readOnly`; docs sets both (`fileName = "docs.md"`), leaving docs clears `frozen`.
- Biome limits: each file ≤ 200 lines, each function ≤ 50 lines; run `.\node_modules\.bin\biome.cmd ci .` (do not use `npx biome ci .`; it misresolves `ci`).
- Tests load `dist/index.html`; run `npm run build` before Playwright. In this Windows environment default `msedge` fails `EACCES`; run Chromium via `npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" <specs>`. Baseline before this plan: 222/222 passing.
- Remove `public/doc.html` and `tests/doc.spec.js` when full markdown guide lands.

## Review Focus

- **Read-only is real:** typing, paste, undo, widget taps, task drawer checkboxes and programmatic click paths must not alter the fact that `docs.md` is frozen; leaving docs must restore editability. Tests: Tasks 1 and 2.
- **No source reveal in docs:** focusing/selecting/clicking headings, alerts, code, Mermaid, tables, task items must keep rendered preview (no raw `#`, backticks, `[!NOTE]`, pipes). Tests: Tasks 1 and 2.
- **Navigation and state transitions:** docs → `#/` empty editable; reload restores docs; drop file from docs skips unsaved dialog and becomes editable; shared/local routes unaffected. Tests: Tasks 1 and 2.
- **Guide completeness and accuracy:** every supported syntax has a valid example (especially alert blockquotes separate with body lines, Mermaid block fallback/stub, footnotes local caveat) and rendered DOM; copy button returns exact guide markdown. Tests: Task 3.
- **Build/file:///offline:** raw import bundled into single-file dist, `file://...#/docs.md` works, no network request for guide; old doc.html absent from dist. Tests: Tasks 1 and 3.

---

### Task 1: Rota `#/docs.md` e modo congelado base

**Files:**
- Create: `src/domains/docs/guide.md` (starter guide with heading, alert, task list, table, code block; expanded in Task 3)
- Create: `src/domains/docs/guide.js`
- Modify: `src/domains/files/routes.js`
- Modify: `src/app/state.js`
- Modify: `src/domains/editor/editor.js`
- Modify: `src/domains/editor/editor-state.js`
- Modify: `src/domains/editor/decorations.js`
- Modify: `src/domains/files/storage.js`
- Modify: `src/domains/files/documents.js`
- Modify: `src/app/main.js`
- Create: `tests/docs-route.spec.js`

**Interfaces:**
- Consumes: `state`, `loadEditorDocument`, `showFileStatus`, `cancelSaveTimer`, `setCurrentRoute`, `routeFromHash`, `readStartupRoute`, `editorFocused`, `refreshPreview`, `buildDecorations`.
- Produces:
  - `DOCS_ROUTE = "docs.md"`, `isDocsRoute(route: string): boolean` in `routes.js`
  - `DOCS_MARKDOWN: string` in `guide.js`
  - `state.frozen: boolean`
  - `setEditorFrozen(view: EditorView, frozen: boolean): void` in `editor.js`
  - `previewFocused(state: EditorState): boolean` in `editor-state.js`
  - `loadEditorDocument(text: string, { focus = true } = {})`
  - `applyDocsDocument()`, `openDocsRoute()` in `documents.js`

- [ ] **Step 1: Write failing tests for route + frozen base**

Create `tests/docs-route.spec.js` with `collectErrors`, `startStaticServer({ serviceWorker: false })`, and helpers. Note: tests run against `dist`; docs starter content must be present for tests to pass. Test 1 `#/docs.md via HTTP abre guia congelado e renderizado`:

```js
const server = await startStaticServer({ serviceWorker: false });
try {
  await page.goto(routeUrl(server.url, "docs.md"));
  await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
  await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
  await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
  await expect(page.locator(".cm-line.cm-heading").first()).toBeVisible();
  expect(await page.locator(".cm-line.cm-heading").first().textContent()).not.toContain("#");
  await expect(page.locator(".cm-line.cm-alert.cm-alert-note")).toHaveCount(1);
  await expect(page.locator(".cm-table")).toHaveCount(1);
  await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
  await expect(page.locator("#outline .outline-item").first()).toBeVisible();
  expect(errors).toEqual([]);
} finally { await server.close(); }
```

Test 2 `docs.md não pode ser editado e copia markdown exato`:

```js
const source = (await readFile("src/domains/docs/guide.md", "utf8")).replace(/\r\n?/g, "\n");
// open via routeUrl server "docs.md"
await page.locator(".cm-content").click();
await page.keyboard.insertText("texto intruso");
await page.keyboard.press("Control+A");
await page.keyboard.insertText("# Hackeado");
await page.keyboard.press("Control+Z");
await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
await page.locator("#copy").click();
await expect(page.locator("#copy")).toHaveText("Copiado");
expect(await readClipboard(page)).toBe(source);
await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
expect(errors).toEqual([]);
```

Also assert clipboard is not `"# Hackeado"` and `.cm-editable`/contenteditable remains `"false"`. Test 3 `file://#/docs.md funciona e reload restaura`:

```js
await page.goto(fileUrl + "#/docs.md");
await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
await page.reload();
await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
```

Test 4 `navegar para #/ limpa e descongela`:

```js
await page.goto(routeUrl(server.url, "docs.md"));
await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
await page.evaluate(() => { location.hash = "#/"; });
await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
await expect(page.locator("#status")).toHaveText("");
await page.locator(".cm-content").click();
await page.keyboard.insertText("editável");
await page.keyboard.press("Control+A");
await page.keyboard.press("Control+C");
expect(await readClipboard(page)).toBe("editável");
```

Adjust navigation to use `page.evaluate(() => { location.hash = "#/"; })` and expect `.cm-line` via poll if needed; assert `errors` empty.

- [ ] **Step 2: Run tests to verify they fail**

`npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-route.spec.js`
Expected: FAIL — no docs route/content/frozen mode; status empty, contenteditable true.

- [ ] **Step 3: Implement route, guide import and frozen base**

- `src/domains/docs/guide.md`: starter markdown containing `# Guia de sintaxe Markdown`, intro, an alert `> [!NOTE]\n> Documento fixo.`, two-item task list (`- [ ] aberta`, `- [x] feita`), a small table, and a `js` fenced code block — valid syntax needed by tests (Task 3 replaces with full guide).
- `src/domains/docs/guide.js`: `import guide from "./guide.md?raw"; export const DOCS_MARKDOWN = guide;`
- `routes.js`: `export const DOCS_ROUTE = "docs.md"; export function isDocsRoute(route) { return route === DOCS_ROUTE; }`; in `routeFromHash`, after `value` extraction return `DOCS_ROUTE` when `value === DOCS_ROUTE` (before local/shared checks). In `readStartupRoute`, allow hash docs on any protocol:
  - compute `const hashRoute = routeFromHash();`
  - if `hashRoute` return it when protocol is http/https OR `isDocsRoute(hashRoute)`; else return null when non-http(s); then existing `?file`/pathname logic for http(s).
- `state.js`: add `frozen: false`.
- `editor.js`: import `{ Compartment, EditorState }`; create `frozenCompartment` and `FROZEN_EXTENSIONS = [EditorState.readOnly.of(true), EditorView.editable.of(false)]`; include `frozenCompartment.of([])` in `editorExtensions`; export `setEditorFrozen(view, frozen)` dispatching `frozenCompartment.reconfigure(frozen ? FROZEN_EXTENSIONS : [])`, `setEditorFocused.of(false)`, `refreshPreview.of(null)`. Guard `focusHandler`: `if (view.state.readOnly) return;`.
- `editor-state.js`: export `previewFocused(state) { return !state.readOnly && (state.field(editorFocused, false) ?? true); }`.
- `decorations.js`: import `previewFocused`; use `const focused = previewFocused(state);` in `collectHiddenBlocks` and `createDecorationContext` (replace direct `state.field(editorFocused...)`).
- `storage.js`: `loadEditorDocument(text, { focus = true } = {})` only `state.view.focus()` when `focus`; `resetToEmptyDocument` sets `state.frozen = false`.
- `documents.js`: import `DOCS_MARKDOWN`, `DOCS_ROUTE`, `isDocsRoute`, `setEditorFrozen`. Set `state.frozen = false` in `applyRouteDocument`, `applySharedDocument`. Add `applyDocsDocument()`/`openDocsRoute()` per spec: cancel timer, saveDirty/lastWriteFailed false, fileHandle null, fileName `"docs.md"`, readOnly true, frozen true, setCurrentRoute(DOCS_ROUTE), `loadEditorDocument(DOCS_MARKDOWN, { focus: false })`, `setEditorFrozen(state.view, true)`, `showFileStatus("Somente leitura")`; `openDocsRoute` closes share-limit/not-found/invalid-share dialogs then applies. In `handlePopState`, if `isDocsRoute(route)` close not-found/invalid-share, call `openDocsRoute()`, return (after existing flush logic).
- `main.js`: import `isDocsRoute` and `openDocsRoute`; startup if `isDocsRoute(startupRoute)` call `openDocsRoute()` before shared/openRoute checks.

- [ ] **Step 4: Run focused + regression**

`.\node_modules\.bin\biome.cmd ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-route.spec.js tests/base.spec.js tests/shared-route.spec.js tests/local-route.spec.js`
Expected: PASS all (baseline base/shared/local tests must remain green).

- [ ] **Step 5: Commit**

```bash
git add src/domains/docs/guide.md src/domains/docs/guide.js src/domains/files/routes.js src/app/state.js src/domains/editor/editor.js src/domains/editor/editor-state.js src/domains/editor/decorations.js src/domains/files/storage.js src/domains/files/documents.js src/app/main.js tests/docs-route.spec.js
git commit -m "feat: add frozen docs route backed by bundled markdown"
```

---

### Task 2: Congelar widgets, drawer de tarefas e drop

**Files:**
- Modify: `src/domains/editor/inline-widgets.js`
- Modify: `src/domains/editor/code-widget.js`
- Modify: `src/domains/editor/table-widget.js`
- Modify: `src/domains/tasks/task-list.js`
- Modify: `src/domains/tasks/tasks.js`
- Modify: `src/domains/editor/markdown-lists.css`
- Modify: `src/domains/files/drop.js`
- Modify: `tests/docs-route.spec.js`

**Interfaces:**
- Consumes: `state.frozen`, `EditorState.readOnly` via `view.state.readOnly`, `buildTaskList`, `confirmReplaceCurrent`, `openDroppedFile`, existing test helpers (`installDropStub`/`dropFile` or `installOpfsDropStub`).
- Produces: read-only guards in widgets/tasks/drop; `.cm-task-checkbox:disabled` styling; additional frozen interaction tests.

- [ ] **Step 1: Write failing interaction tests**

Append tests to `tests/docs-route.spec.js` (reuse server and Chromium config). Test `widgets e drawer de tarefas ficam congelados`:

```js
// open docs route (starter guide has task list, table, code block, alert)
const inlineBoxes = page.locator("input.cm-task-checkbox");
await expect(inlineBoxes).toHaveCount(2);
await expect(inlineBoxes.nth(0)).toBeDisabled();
await expect(inlineBoxes.nth(0)).not.toBeChecked();
await expect(inlineBoxes.nth(1)).toBeDisabled();
await expect(inlineBoxes.nth(1)).toBeChecked();
await inlineBoxes.nth(0).click({ force: true });
await expect(page.locator("input.cm-task-checkbox").nth(0)).not.toBeChecked();

// clicking rendered widgets must not reveal source or change rendered counts
const codeCount = await page.locator("pre.cm-code-block").count();
const titleCount = await page.locator(".cm-alert-title").count();
const tableCount = await page.locator("table.cm-table").count();
expect(codeCount).toBeGreaterThan(0);
expect(titleCount).toBeGreaterThan(0);
expect(tableCount).toBeGreaterThan(0);
await page.locator("pre.cm-code-block").first().click();
await expect(page.locator("pre.cm-code-block")).toHaveCount(codeCount);
await page.locator("table.cm-table").first().click();
await expect(page.locator("table.cm-table")).toHaveCount(tableCount);
await page.locator(".cm-alert-title").first().click();
await expect(page.locator(".cm-alert-title")).toHaveCount(titleCount);
const revealed = (await page.locator(".cm-line").allTextContents()).join("\n");
expect(revealed).not.toContain("# Guia");
expect(revealed).not.toContain("[!NOTE]");
expect(revealed).not.toContain("```");

// tasks drawer checkboxes disabled and toggling does nothing
await page.getByRole("button", { name: "Tarefas" }).click();
const drawerBoxes = page.locator("#tasks input.tasks-checkbox");
await expect(drawerBoxes).toHaveCount(2);
await expect(drawerBoxes.nth(0)).toBeDisabled();
await drawerBoxes.nth(0).click({ force: true });
await expect(page.locator("input.cm-task-checkbox").nth(0)).not.toBeChecked();
await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
```

Exact expected count of `pre.cm-code-block` should match starter guide (1); adjust to `1` and code click retains source code text visible, table/alert stay rendered, no raw `#`/pipes/backticks; errors empty. Test `drop a partir de docs abre arquivo sem diálogo e descongela`:

```js
// HTTP server + installDropStub + dropFile("nota.md", "# Nota")
await page.goto(routeUrl(server.url, "docs.md"));
await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
await installDropStub(page);
await dropFile(page, "nota.md", "# Nota");
await expect(page.locator("#status")).toHaveText("nota.md · Salvo");
await expect(page.locator("#unsaved-dialog")).not.toHaveAttribute("open", "");
await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
await page.locator(".cm-content").click();
await page.keyboard.press("Control+End");
await page.keyboard.insertText(" editado");
await expect(page.locator("#status")).toHaveText("nota.md · Salvo");
```

Use OPFS/FSA stub compatible with existing drop tests (`installDropStub` + `dropFile` works in existing tests with OPFS? `dropFile` uses File; installDropStub getAsFileSystemHandle stub uses getAsFile; existing `file-drop.spec` uses dropFile with installDropStub; mirror that pattern and expect writes maybe). Verify no unsaved dialog open and contenteditable true; errors empty.

- [ ] **Step 2: Run tests to verify they fail**

`npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-route.spec.js`
Expected: FAIL — checkboxes clickable/enabled, clicks reveal/focus/change (or tasks drawer toggles), drop shows unsaved dialog/status mismatch.

- [ ] **Step 3: Implement freeze guards**

- `inline-widgets.js`:
  - `AlertTitleWidget.toDOM(view)`: only add click listener when `!view.state.readOnly`.
  - `TaskCheckboxWidget.toDOM(view)`: `const readOnly = view.state.readOnly; input.disabled = readOnly;` set checked/aria-label as before; only add mousedown/click listeners when `!readOnly`.
- `code-widget.js`: `revealBlockSource(view, el)` returns immediately if `view.state.readOnly`.
- `table-widget.js`: click handler returns if `view.state.readOnly` (or skip adding listener when readOnly).
- `task-list.js`: `buildTaskList(entries, { disabled = false } = {})`; set `checkbox.disabled = disabled`.
- `tasks.js`: `renderTasks` passes `{ disabled: state.frozen }` to `buildTaskList`; `handleTasksChange` starts with `if (state.frozen) { renderTasks(); return; }`.
- `markdown-lists.css`: `.cm-task-checkbox:disabled { opacity: 1; cursor: default; }`.
- `drop.js`: `confirmReplaceCurrent` starts with `if (state.frozen) return true;`; `openDroppedFile` sets `state.frozen = false;` before `setDroppedDocument` (alongside fileHandle/fileName/readOnly assignment).

- [ ] **Step 4: Run focused + regression**

`.\node_modules\.bin\biome.cmd ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-route.spec.js tests/tasks.spec.js tests/block.spec.js tests/table.spec.js tests/mermaid.spec.js tests/file-drop.spec.js`
Expected: PASS all; existing interactive behavior outside docs unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/inline-widgets.js src/domains/editor/code-widget.js src/domains/editor/table-widget.js src/domains/tasks/task-list.js src/domains/tasks/tasks.js src/domains/editor/markdown-lists.css src/domains/files/drop.js tests/docs-route.spec.js
git commit -m "fix: freeze docs widgets and interactions"
```

---

### Task 3: Guia completo e remoção do `doc.html`

**Files:**
- Modify: `src/domains/docs/guide.md` (full documentation content)
- Delete: `public/doc.html`
- Delete: `tests/doc.spec.js`
- Modify: `tests/docs-route.spec.js` (or create `tests/docs-content.spec.js`; prefer create separate `tests/docs-content.spec.js`)
- Create: `tests/docs-content.spec.js`

**Interfaces:**
- Consumes: `routeUrl`, `startStaticServer`, `fileUrl`, `readClipboard`; `src/domains/docs/guide.md`; docs route from Tasks 1–2; rendered classes/CSS from previous plan.
- Produces: complete guide replacing old HTML page; tests proving all sections and rendered examples.

- [ ] **Step 1: Write failing content tests**

Create `tests/docs-content.spec.js`. Stub Mermaid CDN via `page.route("**/mermaid@13.0.0/dist/mermaid.esm.min.mjs", ...)` returning a minimal module `{ initialize(){}, async render(id){ return '<svg xmlns="http://www.w3.org/2000/svg"><text>ok</text></svg>'; } }` (mirror stub in `tests/mermaid.spec.js`). Open `routeUrl(server.url, "docs.md")` with serviceWorker false; assert:

```js
const source = (await readFile("src/domains/docs/guide.md", "utf8")).replace(/\r\n?/g, "\n");
const headingTexts = await page.locator("#outline .outline-item").allTextContents();
for (const title of ["Títulos", "Formatação de texto", "Citações", "Alertas", "Código", "Cores", "Links", "Imagens", "Listas", "Listas de tarefas", "Tabelas", "Menções e referências", "Emojis", "HTML inline", "Comentários HTML", "Notas de rodapé", "Mermaid", "Escapes e quebras de linha", "Limitações"]) {
  expect(headingTexts).toContain(title);
}
for (const sel of [".cm-strong", ".cm-em", ".cm-strike", ".cm-html-sub", ".cm-html-sup", ".cm-html-ins", ".cm-bullet", ".cm-list-depth-2", ".cm-table", ".cm-color-code", ".cm-emoji", ".cm-mention", ".cm-issue-ref", ".cm-footnote-ref", ".cm-footnote-label", "pre.cm-code-block", ".cm-mermaid-block svg", "sup.cm-footnote-ref"]) {
  await expect(page.locator(sel).first()).toBeVisible();
}
await expect(page.locator(".cm-alert-title")).toHaveCount(5);
await expect(page.locator(".cm-table")).toHaveCount(1);
await expect(page.locator("input.cm-task-checkbox")).toHaveCount(2);
await expect(page.locator("input.cm-task-checkbox").nth(1)).toBeChecked();
for (const box of await page.locator("input.cm-task-checkbox").all()) expect(await box.isDisabled()).toBe(true);
expect(await page.locator(".cm-color-swatch").first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(9, 105, 218)");
const renderedLines = (await page.locator(".cm-line").allTextContents()).join("\n");
expect(renderedLines).not.toContain("# Títulos");
expect(renderedLines).not.toContain("[!NOTE]");
await page.locator("#copy").click();
await expect(page.locator("#copy")).toHaveText("Copiado");
expect(await readClipboard(page)).toBe(source);
expect(errors).toEqual([]);
```

Also assert no raw sources visible outside code blocks: joined `.cm-line` text does not contain `"**negrito**"` or `"[!NOTE]"`; assert old standalone files gone is covered by deletion/commit (`dist/doc.html` absent after `npm run build`, can assert `existsSync(path.resolve("dist/doc.html")) === false`). Add test for `#/docs.md` over `file://` maybe Task 1 already. Ensure `.cm-line` `not.toContainText` locator syntax valid; implementer may adapt to evaluate `allTextContents().join("\n")`.

- [ ] **Step 2: Run test to verify it fails**

`npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-content.spec.js`
Expected: FAIL — starter guide missing sections/rendered examples.

- [ ] **Step 3: Write full guide content and remove old standalone page**

- Replace `src/domains/docs/guide.md` with full Portuguese guide:
  - Intro explaining this is rendered by the editor itself and is read-only.
  - Sections with exact headings from test list: `## Títulos`, `## Formatação de texto`, `## Citações`, `## Alertas`, `## Código`, `## Cores`, `## Links`, `## Imagens`, `## Listas`, `## Listas de tarefas`, `## Tabelas`, `## Menções e referências`, `## Emojis`, `## HTML inline`, `## Comentários HTML`, `## Notas de rodapé`, `## Mermaid`, `## Escapes e quebras de linha`, `## Limitações`.
  - Each section: brief explanation, fenced code example (use 4-backtick fences when showing triple fences), and live rendered example. Requirements:
    - Alertas: five valid separate blockquotes each marker + body line (NOTE, TIP, IMPORTANT, WARNING, CAUTION).
    - Cores: inline code `#0969DA`, `rgb(9, 105, 218)`, `hsl(212, 92%, 45%)` first HEX `#0969DA` renders swatch rgb(9,105,218).
    - Listas: nested unordered (`-` depth 2+) and ordered; Tarefas: two checkboxes one `[x]` and one `[ ]`.
    - Tabela rendered with header/body; 1 table in guide (do not include other tables).
    - Menções/refs rendered `@octocat`, `@org/time`, `#123`.
    - Emojis rendered `:smile:`, `:+1:`, `:shipit:` etc.
    - HTML inline rendered `<sub>2</sub>`, `<sup>2</sup>`, `<ins>texto</ins>`, `<br>`; show unsafe tags only inside code fences.
    - Comentários HTML: actual hidden comment example plus code fence explaining; actual comments hidden in rendered preview.
    - Notas de rodapé: reference `[^1]` and definition `[^1]: ...`; local adaptation wording.
    - Mermaid: one ` ```mermaid ` block (simple `graph TD\n  A-->B`).
    - Escapes/quebras: escaped `\*literal\*`, line break examples; include a `---` rule? not required.
    - Limitações: bullets for GitHub-only features, whitelist, curated emojis, footnotes local, visual-only mentions/refs.
  - No external images/network; image example uses relative `./icons/icon-192.png` or data URI.
  - Ensure `**negrito**` inside code fenced examples shown as code, rendered strong exists; no unintended literal `**` outside code for test.
- Delete `public/doc.html` and `tests/doc.spec.js` (`git rm`).
- Optionally update README with one line documenting `#/docs.md`; only if keeping tests/docs unaffected (YAGNI optional; skip unless desired).

- [ ] **Step 4: Run focused + full verification**

`.\node_modules\.bin\biome.cmd ci .`
`npm run build`
`test ! -e dist/doc.html` (PowerShell: `if (Test-Path dist/doc.html) { exit 1 }`)
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-content.spec.js tests/docs-route.spec.js`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js"`
Expected: PASS all (baseline 222 minus removed doc test + new docs tests); Biome clean; `dist/doc.html` absent.

- [ ] **Step 5: Commit**

```bash
git add src/domains/docs/guide.md tests/docs-content.spec.js
git rm public/doc.html tests/doc.spec.js
git commit -m "docs: author full in-editor syntax guide and remove standalone doc page"
```

---

## Self-review notes

- Spec coverage: route/path/startup/popstate Task 1; frozen editor + widgets/tasks/drop Task 2; full guide content + removal of standalone HTML Task 3.
- Interfaces verified: `DOCS_ROUTE`, `DOCS_MARKDOWN`, `state.frozen`, `setEditorFrozen`, `previewFocused`, `buildTaskList(entries, { disabled })` consistent across tasks; Task 2 uses `state.frozen` already set in Task 1; Task 3 guide content matches classes/tests from Tasks 1–2 and previous plan.
- Frozen tests use actual `src/domains/docs/guide.md` read from disk for clipboard equality; Task 3 updates both content and tests together.
- Mermaid content test stubs CDN to stay offline/deterministic; existing real CDN mermaid smoke test remains in `tests/mermaid.spec.js`.
