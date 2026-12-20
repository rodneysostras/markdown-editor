# Ícone de docs, Tab em listas e superseded Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a topbar docs icon linking to `#/docs.md`, make Tab/Shift+Tab indent list items without losing editor focus, and mark the old `doc.html` spec/plan as superseded.

**Architecture:** Pure UI/input adjustments on existing modules: an `<a href="#/docs.md">` styled with the other 28×28 topbar icon controls and included in `header.js` fit math; `indentWithTab` from `@codemirror/commands` added to the editor keymap (it already respects `EditorState.readOnly` used by frozen docs); and historical documentation banners. No new dependencies, routes, or state.

**Tech Stack:** Vite 8 single-file PWA, CodeMirror 6 (`@codemirror/commands`, `@codemirror/view`), vanilla DOM/CSS, Playwright E2E, Biome.

**Spec:** `docs/superpowers/specs/2026-12-19-docs-icon-tab-cleanup-design.md`

## Global Constraints

- No new npm dependencies; no new route/state; `#docs-link` navigates via native hash anchor `#/docs.md` (existing `hashchange` opens frozen guide).
- `#docs-link` accessible name/title `Documentação`, 16×16 inline SVG `aria-hidden="true" focusable="false"`, 28×28 icon button, visible at normal widths, hidden with `#share` in compact when space does not fit; order `doc-count, copy, share, docs-link, tasks-toggle` in `#top-right`.
- Tab keymap must not break frozen docs (`indentMore`/`indentLess` return false on `EditorState.readOnly`) or any non-list editor behavior; focus stays in `.cm-content` in editable mode; source markdown/copy exact.
- Frozen docs, shared links, local files, autosave, PWA behavior unchanged.
- Biome limits file ≤200 lines / function ≤50 lines; run `.\node_modules\.bin\biome.cmd ci .` (not `npx biome ci .`).
- Tests load `dist/index.html`; run `npm run build` first. Default Playwright `msedge` fails `EACCES` here; run Chromium with `npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" <specs>`. Baseline before plan: 229/229 passing.
- Old docs banners use the exact text in the spec; do not alter historical content otherwise.

## Review Focus

- **Icon fit/visibility at narrow widths:** adding a 28px control must not overlap/overflow header or break compact thresholds; tests update ordering and visibleControls and cover 420/500/compact. Task 1.
- **Icon navigation and a11y:** anchor works by click and Enter, label/title correct, reaches frozen `#/docs.md` with status `docs.md · Somente leitura`, back to `#/` unfreezes. Task 1.
- **Tab editing correctness:** Tab nests list item (`  - dois`, depth 2, `◦`, 24px), focus stays editor (no BODY/BUTTON focus leak), Shift+Tab restores depth 1/`•`, exact source preserved; frozen docs unaffected. Task 2.
- **Regression to global keymap:** Tab binding applies everywhere in editable editor; full suite (cursor/navigation/outline/tasks/docs) must remain green. Task 2.
- **Historical clarity:** both old spec and plan visibly say superseded with current references; no historical detail removed. Task 3.

---

### Task 1: Ícone `#docs-link` no topbar

**Files:**
- Modify: `src/domains/layout/header-meta.html`
- Modify: `src/domains/layout/layout.css`
- Modify: `src/domains/layout/header.js`
- Modify: `tests/doc-count.spec.js`
- Modify: `tests/header.spec.js`
- Create: `tests/docs-link.spec.js`

**Interfaces:**
- Consumes: existing topbar markup IDs, `updateActionVisibility`/`measureHeaderParts`/`fitHeader`, route `#/docs.md`, `routeUrl`/`startStaticServer` helpers.
- Produces: `<a id="docs-link" href="#/docs.md" aria-label="Documentação" title="Documentação">` with 16×16 document SVG; `docsLinkWidth` included in header fit; updated tests.

- [ ] **Step 1: Write failing tests**

Create `tests/docs-link.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { routeUrl } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test("ícone de documentação abre #/docs.md congelado", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    const link = page.locator("#docs-link");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "#/docs.md");
    await expect(link).toHaveAttribute("aria-label", "Documentação");
    await expect(link).toHaveAttribute("title", "Documentação");
    expect(await link.locator("svg").getAttribute("width")).toBe("16");
    expect(await link.locator("svg").getAttribute("height")).toBe("16");
    expect(await link.locator("svg").getAttribute("aria-hidden")).toBe("true");
    const box = await link.boundingBox();
    expect(Math.abs(box.width - 28)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - 28)).toBeLessThanOrEqual(1);
    const share = await page.locator("#share").boundingBox();
    const tasks = await page.locator("#tasks-toggle").boundingBox();
    expect(share.x + share.width).toBeLessThanOrEqual(box.x + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(tasks.x + 1);

    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    await page.evaluate(() => { location.hash = "#/"; });
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
    await link.click();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
```

Update tests:
- `tests/doc-count.spec.js:51`: `children` becomes `["doc-count", "copy", "share", "docs-link", "tasks-toggle"]`.
- `tests/header.spec.js`:
  - Test 1 (420px): include `docs = await page.locator("#docs-link").boundingBox()` in box bounds loop and add `expect(share.x + share.width).toBeLessThanOrEqual(docs.x + 1); expect(docs.x + docs.width).toBeLessThanOrEqual(tasks.x + 1);`.
  - Test 2: add `docsLink` box to `[copyBox, share, docsLink, outlineToggle, tasksToggle]` bounds loop and assert `share.x + share.width <= docsLink.x + 1` and `docsLink.x + docsLink.width <= tasksToggle.x + 1`; assert `#docs-link` visible.
  - Test 4 (compact 500 tasks open): assert `#docs-link` hidden when `#share` hidden, and visible after toggle restores. Keep existing share/copy/toggle assertions; if threshold behavior changes due extra control, verify and adjust expected compact thresholds consistently with spec (docs follows share visibility; do not weaken overflow assertions).
  - Test 5 (both drawers at 500): add `"docs-link"` to visibleControls ids list; expect `[]` (hidden).
  - Test 6 (740/760 width): existing assertions remain; verify docs link doesn't cause overflow/hidden copy regression; add docs visibility/box if useful.

- [ ] **Step 2: Run tests to verify they fail**

`npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-link.spec.js tests/doc-count.spec.js tests/header.spec.js`
Expected: FAIL — no `#docs-link`, children list mismatch, hidden/visible or bounding failures.

- [ ] **Step 3: Implement topbar icon**

- `header-meta.html`: insert between `#share` and `#tasks-toggle`:
  ```html
  <a id="docs-link" href="#/docs.md" aria-label="Documentação" title="Documentação"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 1.8h5l3 3v9.4H4z"/><path d="M9 1.8v3h3"/><path d="M6 7.3h4M6 9.8h4"/></svg></a>
  ```
- `layout.css`: add `#docs-link` to combined selector groups (`#outline-toggle, #tasks-toggle, #share, #docs-link` for base, hover, focus-visible); add `box-sizing: border-box` to that base rule and `#docs-link { text-decoration: none; }`.
- `header.js`:
  - `const docsLinkEl = document.getElementById("docs-link");` and `let docsLinkWidth = 28;`
  - in `measureHeaderParts`: measure docs width when computed display not none.
  - in `updateActionVisibility`: compute `shareMinWidth` including docs gap/width; set both `shareButtonEl.style.display` and `docsLinkEl.style.display` using `showShare`; include docs width in `minWidth` and both `copyMinWidth` formulas per spec.
- Confirm order/bounds tests after build; fix any threshold discrepancies only by matching spec (same visibility as share, proper fit math).

- [ ] **Step 4: Run focused + regression**

`.\node_modules\.bin\biome.cmd ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/docs-link.spec.js tests/doc-count.spec.js tests/header.spec.js tests/share-button.spec.js tests/tasks.spec.js tests/docs-route.spec.js`
Expected: PASS all.

- [ ] **Step 5: Commit**

```bash
git add src/domains/layout/header-meta.html src/domains/layout/layout.css src/domains/layout/header.js tests/docs-link.spec.js tests/doc-count.spec.js tests/header.spec.js
git commit -m "feat: add topbar docs link to #/docs.md"
```

---

### Task 2: Tab/Shift+Tab aninha listas sem trocar foco

**Files:**
- Modify: `src/domains/editor/editor.js`
- Modify: `tests/lists.spec.js`

**Interfaces:**
- Consumes: `@codemirror/commands` (`defaultKeymap`, `historyKeymap`, `indentWithTab`), existing editor keymap, list depth decorations, `openEditor`/`replaceDoc`/`readClipboard` helpers.
- Produces: Tab → `indentMore`, Shift+Tab → `indentLess` in editable editor; readonly docs returns false.

- [ ] **Step 1: Write failing test**

Add test to `tests/lists.spec.js`:

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

`npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/lists.spec.js`
Expected: FAIL — Tab não aninha, foco sai do `.cm-content`.

- [ ] **Step 3: Bind `indentWithTab`**

- `src/domains/editor/editor.js`: `import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";` and `keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab])`.
- Do not add custom readOnly bypass; CodeMirror commands already honor `state.readOnly` for frozen docs.

- [ ] **Step 4: Run focused + regression**

`.\node_modules\.bin\biome.cmd ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/lists.spec.js tests/block.spec.js tests/cursor-navigation.spec.js tests/docs-route.spec.js tests/outline.spec.js tests/tasks.spec.js`
Expected: PASS all; in particular frozen docs unchanged and existing navigation/outline/tasks green.

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/editor.js tests/lists.spec.js
git commit -m "fix: indent list items with Tab instead of moving focus"
```

---

### Task 3: Banners superseded nos docs antigos

**Files:**
- Modify: `docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md`
- Modify: `docs/superpowers/plans/2026-12-19-github-visual-syntax.md`

**Interfaces:**
- Consumes: historical docs; references `docs/superpowers/specs/2026-12-19-docs-route-design.md` and `docs/superpowers/plans/2026-12-19-docs-route.md`.
- Produces: superseded notice banner at top of both historical docs.

- [ ] **Step 1: Verify banners absent (failing check)**

Run: `rg -n "Superseded em 2026-12-19" docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md docs/superpowers/plans/2026-12-19-github-visual-syntax.md`
Expected: no matches (exit 1).

- [ ] **Step 2: Add banners**

Insert after the `# ...` title (and blank line) in both files:

```markdown
> **Superseded em 2026-12-19:** a entrega de `public/doc.html` foi substituída pela rota `#/docs.md` — ver `docs/superpowers/specs/2026-12-19-docs-route-design.md` e `docs/superpowers/plans/2026-12-19-docs-route.md`.
```

Keep all historical content below unchanged.

- [ ] **Step 3: Verify banners present**

Run: `rg -n "Superseded em 2026-12-19" docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md docs/superpowers/plans/2026-12-19-github-visual-syntax.md`
Expected: one match in each file (2 lines).

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md docs/superpowers/plans/2026-12-19-github-visual-syntax.md
git commit -m "docs: mark standalone doc.html design and plan as superseded"
```

---

## Self-review notes

- Spec coverage: icon (Task 1), Tab/Shift+Tab (Task 2), banners (Task 3).
- Interfaces consistent: `#docs-link` ID/route/order used by Task 1 tests and CSS/header; Tab test uses existing list classes and helpers; banners exact string shared across Task 3.
- Existing header thresholds may need test updates only for new child order/box/visibility; Task 1 runs header/share/tasks/doc-count/docs-route to catch fit regressions. Full suite final after all tasks.
- Mermaid/docs tests unaffected by keymap; docs frozen readOnly returns false for indent commands.
