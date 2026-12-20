# GitHub Visual & Syntax Implementation Plan

> **Superseded em 2026-12-19:** a entrega de `public/doc.html` foi substituída pela rota `#/docs.md` — ver `docs/superpowers/specs/2026-12-19-docs-route-design.md` e `docs/superpowers/plans/2026-12-19-docs-route.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render markdown with a GitHub-like visual base (light/dark tokens), add the locally renderable syntax from GitHub's basic writing/formatting doc, and ship a standalone `public/doc.html` guide.

**Architecture:** Keep CodeMirror live preview and extend it with focused decoration/widget modules. All markdown colors flow through `--md-*` tokens in `src/styles/markdown-tokens.css` (light defaults, dark via `prefers-color-scheme`); chrome tokens stay untouched. New inline syntax is rendered into safe DOM nodes/widgets, mirrored in table-cell inline rendering, and never mutates source markdown. `doc.html` is a static, network-free page that mirrors the same token contract inline.

**Tech Stack:** Vite 8, CodeMirror 6, `@codemirror/lang-markdown` / `@lezer/markdown`, vanilla JS/DOM, CSS custom properties, Playwright E2E, Biome.

**Spec:** `docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md`

## Global Constraints

- No new npm dependencies.
- No theme UI, selector, persistence, `data-theme`, or extra themes; only light/dark via `@media (prefers-color-scheme: dark)`.
- Markdown component CSS uses `var(--md-*)` for colors; no hardcoded colors in component CSS except `currentColor` and the checkbox check SVG data URI. Future themes only override token blocks.
- Chrome/app tokens (`--bg`, `--fg`, `--surface`, drawers, dialogs) stay visually unchanged; `--alert-*` become aliases to `--md-alert-*` so `#share.copied` keeps `rgb(26, 127, 55)` in light.
- Never use `innerHTML` with user content. Only whitelisted attribute-less HTML tags render; all other HTML stays literal text.
- Source markdown is never modified; copy/autosave/Ctrl+S preserve exact bytes. Touched/active tokens reveal raw source following existing decoration conventions.
- Biome limits: each file ≤ 200 lines, each function ≤ 50 lines (`npx biome ci .` must pass; `src/**`, `build/**`, config files included; `tests/**` and `docs/**` excluded).
- Build before E2E: `npm run build`. Playwright tests load `dist/index.html` (and `dist/doc.html`).
- This Windows environment's default `msedge` channel fails with `EACCES`; run E2E with Chromium via `npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" ...`. Baseline on this worktree: 194/194 passing with that config.
- `public/doc.html` must be standalone/offline (inline CSS, no external fonts/scripts/images/network requests), use the same `--md-*` token names/values inline, and be copied to `dist/doc.html` by Vite.

## Review Focus

- **Unsafe HTML injection:** `<script>`, `<img onerror>`, `<b>`, attributes, malformed/unclosed whitelist tags must stay literal; no script/img/b element may be created from raw HTML. Tests: Task 5 editor + table tests.
- **Active/touched editing:** every new token (color, emoji, mention/ref, footnote, HTML tag/br, comment) reveals its raw source when touched and restores rendering when left; arrows/selection/copy keep working. Tests: Tasks 3, 4, 5 active reveal/copy tests.
- **Pattern leaks into protected contexts:** `@`, `#123`, `:emoji:`, `[^1]`, color values and HTML inside inline code, fences, links, autolinks/URLs, comments and alert markers must not transform. Tests: Tasks 3, 4, 5 protected-context tests.
- **Dark/light token wiring:** computed dark styles must resolve to dark `--md-*` values, and alert/share tests must follow the new tokens without breaking chrome. Tests: Task 1 light+dark computed styles and updated `tests/alerts.spec.js`.
- **Table-cell parity and safety:** table cells must render new inline syntax through `renderInline` (colors, emojis, mentions/refs, footnotes, whitelist/br) while non-whitelisted HTML remains literal. Tests: Tasks 3, 4, 5 table tests plus existing `tests/table.spec.js`.

---

### Task 1: Theme tokens + GitHub visual base

**Files:**
- Create: `src/styles/markdown-tokens.css`
- Create: `src/domains/editor/markdown-lists.css`
- Modify: `src/styles/tokens.css`
- Modify: `src/app/app.css`
- Modify: `src/domains/editor/editor.css`
- Modify: `src/domains/editor/editor-blocks.css`
- Create: `tests/github-style.spec.js`
- Modify: `tests/alerts.spec.js:92,100`

**Interfaces:**
- Consumes: existing `openEditor`, `replaceDoc` helpers; existing CSS class names (`cm-h1..6`, `cm-strong`, `cm-link`, `cm-inline-code`, `cm-blockquote`, `cm-alert-*`, `cm-code-block`, `cm-table`, `cm-task-checkbox`, `cm-hr`).
- Produces: `--md-*` token contract from the spec in `markdown-tokens.css`; `--alert-note/tip/important/warning/caution` aliases in `tokens.css`; visual CSS rules consumed by later tasks.

- [ ] **Step 1: Write failing visual test**

Create `tests/github-style.spec.js` with `collectErrors`, `openEditor`, `replaceDoc`, `setDoc(page, doc)` = `replaceDoc(page, doc + "\n\nfim"); page.keyboard.press("Control+End")`. Test 1 loads a doc containing `# Titulo`, `## Sub`, `### Terceiro`, `**forte**`, `[link](https://ex.com)`, `` `code` ``, `> cita`, a 4-row table, `- [ ] tarefa`, a `js` fence and `---`. In `page.evaluate`, resolve computed custom properties via a probe (`resolve(name)`) and component computed styles. Assert:

```js
expect(info.h1Border).toMatchObject({ width: "1px", style: "solid", color: info.tokens.heading });
expect(info.h2Border).toMatchObject({ width: "1px", style: "solid", color: info.tokens.heading });
expect(info.h3Border).toBe("none");
expect(info.headingWeight).toBe("600");
expect(info.strongWeight).toBe("600");
expect(info.linkColor).toBe(info.tokens.link);
expect(info.linkDecoration).toBe("none");
expect(info.inlineCodeBg).toBe(info.tokens.inlineBg);
expect(info.inlineCodeRadius).toBe("6px");
expect(info.codeBlockBg).toBe(info.tokens.blockBg);
expect(info.quote).toEqual({ width: "4px", color: info.tokens.border, fg: info.tokens.quote });
expect(info.table).toEqual({ headBg: info.tokens.headerBg, cellBorder: info.tokens.border, stripeBg: info.tokens.stripeBg });
expect(info.hr).toEqual({ height: "4px", bg: info.tokens.hr });
expect(info.checkbox).toMatchObject({ appearance: "none", width: "16px", height: "16px", radius: "4px", borderColor: info.tokens.checkboxBorder, bg: info.tokens.checkboxBg });
```

Add a checkbox checked assertion: click `input.cm-task-checkbox`, expect it checked and computed `backgroundColor === tokens.checkboxCheckedBg` and `backgroundImage` starts with `"url("`. Then `page.emulateMedia({ colorScheme: "dark" })`, re-read tokens/styles and assert dark token values differ from light, `h1Border.color === dark.tokens.heading`, `linkColor === dark.tokens.link`, `inlineCodeBg === dark.tokens.inlineBg`, and `checkboxExpanded.borderColor === dark.tokens.checkboxBorder`. Assert `errors` empty.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-style.spec.js`
Expected: FAIL — computed borders/tokens/checkbox differ from assertions.

- [ ] **Step 3: Implement tokens and CSS base**

Implement the exact token values and visual rules from `docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md` sections “Contrato de temas” and “Comportamento visual”:
- `markdown-tokens.css`: light `:root` tokens and dark `@media (prefers-color-scheme: dark)` overrides exactly as listed. Import in `app.css` right after `tokens.css`.
- `tokens.css`: remove literal `--alert-*` values from light/dark blocks; add `--alert-note: var(--md-alert-note)` … `--alert-caution: var(--md-alert-caution)`.
- `editor.css`: GitHub font stack/16px/1.5; heading sizes/weights and `.cm-h1`, `.cm-h2` border-bottom + `padding-bottom: 0.3em` with selector specificity `.cm-editor .cm-line.cm-h1, .cm-editor .cm-line.cm-h2`; `.cm-editor .cm-line.cm-heading` padding top/bottom; `strong 600`; link no underline + `:hover` underline; inline code GitHub values; keep images/cursor. Move `.cm-bullet` rules to `markdown-lists.css`.
- `editor-blocks.css`: convert markdown component colors to `--md-*` and apply exact blockquote/alert/code/Mermaid/table/hr rules from spec; remove old `.cm-task-checkbox` rule (moved to lists CSS).
- `markdown-lists.css`: custom checkbox CSS per spec (native input kept; `appearance: none`, checked SVG data URI check mark, focus-visible outline) and base `.cm-bullet` `color: var(--md-muted)`. Import in `app.css` after `editor-blocks.css`.
- Update `tests/alerts.spec.js` to resolve `--md-alert-${type}` and `--md-fg` instead of `--alert-${type}` / `--fg`; keep all alert assertions/behavior unchanged.

- [ ] **Step 4: Run focused + regression checks**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-style.spec.js tests/alerts.spec.js tests/share-button.spec.js tests/table.spec.js`
Expected: PASS all; Biome clean. Note: `share-button.spec.js` still expects `rgb(26, 127, 55)` for light share copied color.

- [ ] **Step 5: Commit**

```bash
git add src/styles/markdown-tokens.css src/domains/editor/markdown-lists.css src/styles/tokens.css src/app/app.css src/domains/editor/editor.css src/domains/editor/editor-blocks.css tests/github-style.spec.js tests/alerts.spec.js
git commit -m "feat: add github-style markdown theme tokens and base styles"
```

---

### Task 2: Nested list hierarchy, markers and ordered list styling

**Files:**
- Modify: `src/domains/editor/decoration-block.js`
- Modify: `src/domains/editor/decoration-rules.js`
- Modify: `src/domains/editor/decorations.js`
- Modify: `src/domains/editor/inline-widgets.js`
- Modify: `src/domains/editor/markdown-lists.css`
- Create: `tests/lists.spec.js`

**Interfaces:**
- Consumes: `ctx.ranges`, `ctx.quotes`, `ctx.touches`, `ctx.hide`, `ctx.mark`, `ctx.childrenOf`, `ctx.lineHidden`; `BulletWidget`; `decorateQuoteLines(ctx)`.
- Produces: `BulletWidget(depth = 1)` rendering `•`/`◦`/`▪`; `ctx.listLines: Map<lineFrom, depth>`; combined line classes `cm-blockquote... cm-list-item cm-list-depth-N`; `markdown-lists.css` depth paddings 24px per level through depth 6.

- [ ] **Step 1: Write failing list tests**

Create `tests/lists.spec.js` with `collectErrors`, `openEditor`, `replaceDoc`, `line(page, i)` and `setDoc` (append `\n\nfim` + `Control+End`). Test 1 nested bullets `- um\n  - dois\n    - tres\n      - quatro`:

```js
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
```

Test 2 ordered nested `1. um\n   1. dois\n      1. tres`: lines maintain texts `"1. um"`, `"1. dois"`, `"1. tres"`, classes `cm-list-depth-1/2/3`, padding `0/24/48px`, `.cm-list-number` on each marker, no `.cm-bullet`. Test 3 nested tasks `- [ ] a\n  - [x] b`: depth 1/2 classes, padding `0/24px`, checkboxes count 2 and checked/second, texts contain no `-`/`[ ]`/`[x]`. Test 4 active nested line: doc `- um\n  - dois\n\nfim`; after `Control+End` then `Control+Home`, `ArrowDown`, `ArrowRight`, `ArrowRight`, line 1 should reveal raw source `"  - dois"` and have 0 `.cm-bullet`; copy via `Control+A`/`Control+C` still equals original doc (`- um\n  - dois\n\nfim`). Assert no page/console errors in all tests.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/lists.spec.js`
Expected: FAIL — no `cm-list-item`/depth classes/padding, depth bullets still `•`.

- [ ] **Step 3: Implement list hierarchy**

- `inline-widgets.js`: `BulletWidget` constructor `(depth = 1)`, stores clamped marker index, `eq` compares depth, `toDOM` sets `span.className = "cm-bullet"` and `textContent` = `["•", "◦", "▪"][Math.min(depth - 1, 2)]` (clamp <0 to 0).
- `decorations.js`: add `listLines: new Map()` to `ctx`.
- `decoration-block.js`: add `listDepth(item)` counting ancestor `BulletList`/`OrderedList` nodes (clamped 1..6). In `decorateListMark` when hidden return false. For task branch (marker exists, neither node nor marker touched): hide marker + trailing space, hide line leading indent `line.from..node.from` when non-empty, set `ctx.listLines.set(line.from, depth)`; keep `return false`. For bullet branch (not touched): hide leading indent, set listLines depth, replace `ListMark` with `new BulletWidget(depth)`. For ordered branch (`OrderedList` ListMark, not touched): hide leading indent, set listLines depth, `ctx.mark(node.from, node.to, "cm-list-number")`, return false. Touched branches return false without hiding/line padding so raw source shows.
- `decoration-rules.js`: change `decorateQuoteLines(ctx)` to iterate union of `ctx.quotes.keys()` and `ctx.listLines.keys()`; build one line `Decoration.line` per position combining alert/blockquote classes (existing logic) and `cm-list-item cm-list-depth-${depth}` when present; keep skipping `ctx.lineHidden(pos)`.
- `markdown-lists.css`: add `.cm-line.cm-list-depth-2..6` `padding-left: 24px/48px/72px/96px/120px`; `.cm-list-number { color: var(--md-muted); font-variant-numeric: tabular-nums; }`.

- [ ] **Step 4: Run focused + regression**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/lists.spec.js tests/block.spec.js tests/cursor-navigation.spec.js tests/alerts.spec.js`
Expected: PASS all.

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/decoration-block.js src/domains/editor/decoration-rules.js src/domains/editor/decorations.js src/domains/editor/inline-widgets.js src/domains/editor/markdown-lists.css tests/lists.spec.js
git commit -m "feat: render nested list hierarchy with level markers and spacing"
```

---

### Task 3: Color swatches and emoji shortcodes (inline + tables)

**Files:**
- Create: `src/domains/editor/color.js`
- Create: `src/domains/editor/emojis.js`
- Create: `src/domains/editor/markdown-language.js`
- Create: `src/domains/editor/github-widgets.js`
- Create: `src/domains/editor/decoration-github.js`
- Create: `src/domains/editor/inline-render.js`
- Modify: `src/domains/editor/decoration-inline.js`
- Modify: `src/domains/editor/decoration-rules.js`
- Modify: `src/domains/editor/decorations.js` (only if context/wiring needed; reuse existing `buildDecorations` merge)
- Modify: `src/domains/editor/editor.js`
- Modify: `src/domains/editor/markdown.js` (remove inline renderer, keep tables)
- Modify: `src/domains/editor/table-widget.js`
- Modify: `src/domains/editor/editor.css`
- Create: `tests/github-inline.spec.js`

**Interfaces:**
- Consumes: `ctx` decoration API; `directChildren`, `tableData`; `markdownLanguage`; existing table widgets/tests.
- Produces:
  - `colorFromCode(text: string): string | null` (`color.js`)
  - `EMOJIS`, `emojiFor(shortcode: string): string | null`, `emojiExtension` (`emojis.js`)
  - `githubMarkdown` (LanguageSupport) and `githubParser` (parser with emoji extension) (`markdown-language.js`)
  - `ColorCodeWidget(text, css)`, `EmojiWidget(glyph)` (`github-widgets.js`)
  - `decorateEmoji`, `decorateHtmlTag`, `decorateComment`, `decorateCommentBlock` (later tasks) in `decoration-github.js`; `createGithubHandlers(ctx)` merged by `createInlineHandlers`
  - `renderInline(text)` exported from `inline-render.js`; `markdown.js` no longer exports it.

- [ ] **Step 1: Write failing color/emoji tests**

Create `tests/github-inline.spec.js`. Test 1 color swatches: doc `` `#0969DA` `rgb(9, 105, 218)` `hsl(212, 92%, 45%)` `#12` ` #fff ` ``. After `setDoc`/`Control+End` assert:
- `.cm-color-code` count 3; texts `["#0969DA", "rgb(9, 105, 218)", "hsl(212, 92%, 45%)"]`.
- `.cm-color-swatch` count 3; first two computed backgroundColor `"rgb(9, 105, 218)"`; third equals computed backgroundColor of a probe div with `style.backgroundColor = "hsl(212, 92%, 45%)"`.
- `.cm-inline-code:not(.cm-color-code)` count 2 (invalid `#12` and ` #fff ` stay normal code); no swatch inside them.
- `Control+A`: `.cm-color-code` count 0 and line text contains raw backtick source; `Control+End`: count 3 again.
- Copy via `Control+A`, `Control+C`, `readClipboard` equals original doc (append `fim` source exactly).

Test 2 emojis: doc `:smile: :+1: :shipit: :unknown:`. Expect `.cm-emoji` count 3, texts `["😄", "👍", "🐿️"]`; line text contains `:unknown:` and not `:smile:`; `Control+A` -> `.cm-emoji` count 0 and line text contains `:smile:` and `:+1:`; `Control+End` -> count 3. Test 3 table: doc header `| `#0969DA` | :+1: |`, delimiter, body `| ok | :unknown: |`; expect `.cm-table .cm-color-code` 1 with swatch bg `rgb(9, 105, 218)`, `.cm-table .cm-emoji` text `👍`, body unknown cell text `:unknown:`. Assert no errors.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-inline.spec.js`
Expected: FAIL — no `.cm-color-code`/`.cm-emoji`; source shows raw.

- [ ] **Step 3: Implement color, emojis, parser, widgets and table parity**

- `color.js`: `colorFromCode(text)` validates exact inner string (no trimming): HEX `^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`; RGB `^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$` with each 0..255; HSL `^hsl\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*\)$` with h 0..360, s/l 0..100. Return validated CSS string or null.
- `emojis.js`: curated `EMOJIS` map with at least every entry listed in the spec (including `+1`, `-1`, `shipit`, plus common words); `emojiFor(shortcode)` returns glyph or null. Export `emojiExtension = { parseInline: [{ name: "EmojiPlus", parse(cx, next, pos) { ... } }] }` matching `^[+-][a-zA-Z_0-9]+:` after `:` and returning `cx.elt("Emoji", pos, pos + 1 + match[0].length)` (probe verified this adds `Emoji` nodes for `:+1:`/`:-1:`).
- `markdown-language.js`: `export const githubMarkdown = markdown({ base: markdownLanguage, extensions: [emojiExtension] }); export const githubParser = githubMarkdown.language.parser;` Update `editor.js` markdown extension to use `githubMarkdown` (still `addKeymap: false`, `pasteURLAsLink: false`).
- `github-widgets.js`: `ColorCodeWidget(text, css)` -> `toDOM` creates `span.cm-inline-code.cm-color-code` containing `span.cm-color-swatch` (`aria-hidden="true"`, `style.backgroundColor = css`) + text node `text`; `eq` compares text/css. `EmojiWidget(glyph)` -> `toDOM` creates `span.cm-emoji` with `textContent = glyph`; `eq` compares glyph.
- `decoration-inline.js`: extend `decorateInlineCode` after finding marks: compute inner text; `const css = colorFromCode(inner)`; when `css` and node not touched, replace whole node range with `Decoration.replace({ widget: new ColorCodeWidget(inner, css) })` and return false. Touched still marks raw with `cm-inline-code`; invalid stays current behavior.
- `decoration-github.js`: export `decorateEmoji(ctx, node)` using `emojiFor(doc.sliceString(node.from+1,node.to-1))`; skip if hidden/touched or unknown; push `Decoration.replace({ widget: new EmojiWidget(glyph) }).range(node.from,node.to)` and return false. Export `createGithubHandlers(ctx)` with `Emoji` handler; `decoration-rules.js` spreads `...createGithubHandlers(ctx)` in `createInlineHandlers`.
- `inline-render.js`: move `directChildren` import + `renderInline`/inline handlers from `markdown.js`; use `githubParser` instead of `markdownLanguage.parser`; add `Emoji` handler (known -> span `.cm-emoji`, unknown -> raw text), extend `appendInlineCode` for color swatch using `colorFromCode`. Update `table-widget.js` import to `./inline-render.js`; keep `markdown.js` exporting `directChildren`, `tableRowCells`, `tableData`.
- `editor.css`: add `.cm-color-code { display: inline-flex; align-items: center; gap: .35em; }`, `.cm-color-swatch { width: .9em; height: .9em; border-radius: 50%; border: 1px solid var(--md-color-swatch-border); flex: none; display: inline-block; }`, `.cm-emoji { font-family: inherit; }`.

- [ ] **Step 4: Run focused + regression**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-inline.spec.js tests/inline.spec.js tests/table.spec.js tests/block.spec.js`
Expected: PASS all (existing `<b>`/`<img>` table test still literal).

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/color.js src/domains/editor/emojis.js src/domains/editor/markdown-language.js src/domains/editor/github-widgets.js src/domains/editor/decoration-github.js src/domains/editor/inline-render.js src/domains/editor/decoration-inline.js src/domains/editor/decoration-rules.js src/domains/editor/editor.js src/domains/editor/markdown.js src/domains/editor/table-widget.js src/domains/editor/editor.css tests/github-inline.spec.js
git commit -m "feat: render inline color swatches and emoji shortcodes"
```

---

### Task 4: Mentions, issue references and footnotes (inline + tables)

**Files:**
- Create: `src/domains/editor/github-text.js`
- Modify: `src/domains/editor/github-widgets.js`
- Modify: `src/domains/editor/decorations.js`
- Modify: `src/domains/editor/inline-render.js`
- Modify: `src/domains/editor/editor.css`
- Create: `tests/github-text.spec.js`

**Interfaces:**
- Consumes: `ctx.doc`, `ctx.ranges`, `ctx.touches`, `ctx.mark`, `ctx.intersectsHidden`, `ctx.lineHidden`, `ctx.alertMarkers`; `githubParser`; `renderInline`; tree node names from `@lezer/markdown`.
- Produces: `decorateGithubText(ctx, tree)` adding decorations for `.cm-mention`, `.cm-issue-ref`, `.cm-footnote-ref`, `.cm-footnote-label` and line class `cm-footnote-def`; `FootnoteRefWidget(label)` and `FootnoteLabelWidget(label)` in `github-widgets.js`; table-cell support in `inline-render.js`.

- [ ] **Step 1: Write failing text-pattern tests**

Create `tests/github-text.spec.js` with helpers. Test 1 mentions/refs: doc `Oi @octocat e @org/team, veja #123 e #45. Email a@b.com e `@nao #9`.` with `setDoc`/`Control+End`:

```js
await expect(page.locator(".cm-mention")).toHaveText(["@octocat", "@org/team"]);
await expect(page.locator(".cm-issue-ref")).toHaveText(["#123", "#45"]);
expect(await line(page, 0).textContent()).toContain("a@b.com");
await expect(page.locator(".cm-inline-code .cm-mention")).toHaveCount(0);
await expect(page.locator(".cm-inline-code .cm-issue-ref")).toHaveCount(0);
```

Add protected contexts test: `[@user #1](https://x.com/@a#2) https://x.com/#3 #123abc <!-- @x #9 -->` (comment remains protected; Task 5 will hide it) -> `.cm-mention` 0, `.cm-issue-ref` 0. Add active reveal test with `Oi @octocat #123`: `Control+A` -> both counts 0 and text contains raw; `Control+End` -> counts 1 each (one mention, one ref).

Test 2 footnotes: doc `Texto[^1] e [^nota].\n\n[^1]: primeira nota\n[^nota]: segunda **forte**` with `setDoc`: expect `.cm-footnote-ref` texts `["1", "nota"]`, `.cm-footnote-label` texts `["1.", "nota."]`, `.cm-line.cm-footnote-def` count 2, second definition line `.cm-strong` text `"forte"`, rendered line texts contain no `[^`; copy via Ctrl+A/C equals exact source. Test 3 active reveal: doc `[^1]: nota\n\nTexto[^1]\n\nfim`; after `Control+End` wait then `Control+Home` should reveal raw `[^1]: nota` on line 0 (definition label/widget gone) and `.cm-footnote-ref` on line 2 remains; moving to `Control+End` shows `.cm-footnote-label` again. Test 4 code exclusion + table: doc `` `[^1]` e [^1] `` (caret end) expect only 1 `.cm-footnote-ref` (not inside inline code). Table doc header `| a[^1] |` + delimiter + body `| @user #7 |` expect `.cm-table .cm-footnote-ref` text `"1"`, `.cm-table .cm-mention` text `"@user"`, `.cm-table .cm-issue-ref` text `"#7"`. Assert no errors.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-text.spec.js`
Expected: FAIL — no mention/ref/footnote classes/widgets.

- [ ] **Step 3: Implement scanner, widgets, CSS and inline-render parity**

- `github-widgets.js`: add `FootnoteRefWidget(label)` -> `<sup class="cm-footnote-ref">label</sup>`, `FootnoteLabelWidget(label)` -> `<span class="cm-footnote-label">${label}.</span>`, both with `eq` compare label.
- `github-text.js`: export `decorateGithubText(ctx, tree)`.
  - Collect protected ranges by iterating `tree` (`tree.iterate({ enter(node) { ... } })`): skip entire node for `FencedCode`, `CodeBlock`, `InlineCode`, `HTMLBlock`, `HTMLTag`, `Comment`, `CommentBlock`, `Image`, `Autolink`, `URL`, `Table`, `LinkReference`; for `Link`, protect whole node unless its raw source matches `^\[\^[^\s\]]+\]$` (footnote ref). Also treat `ctx.alertMarkers` ranges as protected. Subtract protected intervals from each line to get unprotected segments (line-local).
  - For each line, if start matches definition regex `^ {0,3}\[\^([^\s\]]+)\]:[ \t]*` and is unprotected: if line touched (`ctx.touches(line.from, line.to)`) skip all decoration on that line; else add line decoration `Decoration.line({ class: "cm-footnote-def" }).range(line.from)`, replace marker+spaces `[match.index .. match.index+match[0].length]` with `FootnoteLabelWidget(label)`, then scan remainder of line; note line decoration may need map to avoid duplicate with quote/list — if combined line decoration needed, coordinate with Task 2 line classes: add `ctx.footnoteLines = new Map()` and combine in `decorateQuoteLines` instead of pushing standalone line decoration. (Implementer must combine all line classes in `decoration-rules.js` to avoid overlapping line decorations.)
  - Scan unprotected segments with combined regexes, skip match if `ctx.touches(from, to)` or `ctx.intersectsHidden(from, to)`:
    - Footnote ref `\[\^([^\s\]]+)\]` -> replace whole range with `FootnoteRefWidget(label)`.
    - Mention `@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)?` only when preceding char is absent or not `[A-Za-z0-9_/]` -> `ctx.mark(from, to, "cm-mention")`.
    - Issue ref `#(\d+)` only when preceding char absent or not `[A-Za-z0-9_/\\]` and next char is absent or not `[A-Za-z0-9_]` -> `ctx.mark(from, to, "cm-issue-ref")`.
  - `decorations.js`: call `decorateGithubText(ctx, getTree(state))` after `decorateTree` and before line decoration pass. Ensure `ctx` has any new map initialized; keep file ≤200 lines.
  - `decoration-rules.js`: extend combined line-class function to include `ctx.footnoteLines` (`cm-footnote-def`) if used.
  - `editor.css`: `.cm-link, .cm-mention, .cm-issue-ref`? Keep link styling separate; add `.cm-mention { color: var(--md-link); font-weight: 600; }`, `.cm-issue-ref { color: var(--md-link); }`, `.cm-footnote-ref { font-size: .75em; font-weight: 600; color: var(--md-link); }`, `.cm-footnote-label { color: var(--md-muted); font-size: .9em; }`, `.cm-line.cm-footnote-def { border-left: 2px solid var(--md-border); padding-left: 14px; color: var(--md-muted); }`.
  - `inline-render.js`: in `appendInlineChildren` / `appendWrapped`, route raw text gaps through a helper `appendGithubText(parent, text)` that splits mentions/issue refs into spans (same regex/boundary rules) and appends plain text otherwise. Handle `Link` nodes without URL/LinkLabel and label starting `^` (from parser marks) as `<sup class="cm-footnote-ref">label.slice(1)</sup>` instead of `.cm-link`.

- [ ] **Step 4: Run focused + regression**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-text.spec.js tests/github-inline.spec.js tests/table.spec.js tests/inline.spec.js tests/block.spec.js`
Expected: PASS all.

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/github-text.js src/domains/editor/github-widgets.js src/domains/editor/decorations.js src/domains/editor/decoration-rules.js src/domains/editor/inline-render.js src/domains/editor/editor.css tests/github-text.spec.js
git commit -m "feat: highlight mentions, issue references and local footnotes"
```

---

### Task 5: Safe inline HTML whitelist and hidden HTML comments (inline + tables)

**Files:**
- Modify: `src/domains/editor/decoration-github.js`
- Modify: `src/domains/editor/decoration-rules.js`
- Modify: `src/domains/editor/github-widgets.js`
- Modify: `src/domains/editor/inline-render.js`
- Modify: `src/domains/editor/editor.css`
- Create: `tests/github-html.spec.js`

**Interfaces:**
- Consumes: `createGithubHandlers(ctx)`, `ctx.touches`, `ctx.hide`, `ctx.mark`, `ctx.doc`, `ctx.childrenOf`; `githubParser`; `appendInlineChildren` in `inline-render.js`.
- Produces: `BrWidget`; `decorateHtmlTag`, `decorateComment`, `decorateCommentBlock` handlers in `createGithubHandlers`; CSS `.cm-html-sub`, `.cm-html-sup`, `.cm-html-ins`, `.cm-comment-hidden`; table-cell whitelist rendering (`sub`, `sup`, `ins`, `br`).

- [ ] **Step 1: Write failing HTML/comment tests**

Create `tests/github-html.spec.js`. Test 1 whitelist + safety: doc `H<sub>2</sub>O x<sup>2</sup> <ins>novo</ins> a<br>b <b>cru</b> <script>alert(1)</script> <img src=x onerror=alert(1)>` with `setDoc`/`Control+End`:

```js
await expect(line(page, 0).locator(".cm-html-sub")).toHaveText("2");
await expect(line(page, 0).locator(".cm-html-sup")).toHaveText("2");
await expect(line(page, 0).locator(".cm-html-ins")).toHaveText("novo");
await expect(line(page, 0).locator("br")).toHaveCount(1);
expect(await line(page, 0).textContent()).not.toContain("<sub>");
expect(await line(page, 0).textContent()).not.toContain("<sup>");
expect(await line(page, 0).textContent()).not.toContain("<ins>");
expect(await line(page, 0).locator("b")).toHaveCount(0);
await expect(line(page, 0).locator("script")).toHaveCount(0);
await expect(line(page, 0).locator("img")).toHaveCount(0);
expect(await line(page, 0).textContent()).toContain("<b>cru</b>");
expect(await line(page, 0).textContent()).toContain("<script>alert(1)</script>");
expect(await line(page, 0).textContent()).toContain("<img src=x onerror=alert(1)>");
```

Test 2 active reveal: doc `H<sub>2</sub>O` with `setDoc`; `Control+A` -> `.cm-html-sub` count 0 and line text contains `<sub>2</sub>`; `Control+End` -> count 1. Test 3 malformed/unclosed: `<sub>aberto` and `<span>x</span>` remain literal; `<br>`/`<br/>`/`<br />` all become `<br>` (headless count 3). Test 4 comments: doc `antes <!-- oculto --> depois\n\n<!-- bloco\noculto -->\n\nfim`; after `setDoc`/`Control+End` expect `.cm-line.cm-comment-hidden` count 2, join of `.cm-line` textContents does not contain `"oculto"` or `"<!"`, line 0 text contains `"antes"` and `"depois"`. Active reveal test: doc `<!-- oculto -->\n\nfim`; `Control+Home` -> raw `<!-- oculto -->` visible and `.cm-comment-hidden` count 0; `Control+End` -> hidden. Fence test: doc "```\n<!-- x -->\n```" -> `pre.cm-code-block` exists, code text contains `<!-- x -->`, `.cm-comment-hidden` count 0. Test 5 table parity: header `| a <sub>1</sub> <br> b | <b>x</b> | <script>alert(1)</script> |`, delimiter `| --- | --- | --- |`, body `| ok | ok | ok |`; expect first `th` has `sub` text `"1"`, 1 `br`, raw tags absent; second `th` text `"<b>x</b>"` with 0 `b`; third `th` text literal script with 0 `script`. Copy exact source via Ctrl+A/C after comment/HTML doc equals source. Assert no errors.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-html.spec.js`
Expected: FAIL — raw whitelist tags visible, comments visible, no `.cm-comment-hidden`.

- [ ] **Step 3: Implement whitelist HTML and comments**

- `github-widgets.js`: `BrWidget` returns `document.createElement("br")`; `eq` true for `BrWidget`; `ignoreEvent` true.
- `decoration-github.js`:
  - Helpers: `HTML_PAIR_RE = /^<(sub|sup|ins)>$/i`, `HTML_CLOSE_RE = /^<\/(sub|sup|ins)>$/i`, `HTML_BR_RE = /^<br\s*\/?>$/i`.
  - `decorateHtmlTag(ctx, node)`: return false if hidden/touched. If `HTML_BR_RE` matches raw tag and not touched: replace node range with `BrWidget`. For open pair match: find next sibling HTMLTag under same parent whose raw text matches closing same tag (iterate `node.nextSibling`); if not found return false (literal). If `ctx.touches(node.from, close.to)` return false (raw). Else `ctx.hide(node.from,node.to)`, `ctx.hide(close.from,close.to)`, `ctx.mark(node.to, close.from, "cm-html-" + tag.toLowerCase())`; return false. Closing/unmatched tags return false (literal).
  - `decorateComment(ctx, node)`: if hidden/touched return false; push `Decoration.replace({}).range(node.from,node.to)`; return false.
  - `decorateCommentBlock(ctx, node)`: if hidden or `ctx.touches(node.from,node.to)` return false; for each line from `doc.lineAt(node.from).number` to `doc.lineAt(Math.max(node.from,node.to-1)).number`: push `Decoration.line({ class: "cm-comment-hidden" }).range(line.from)`; if line.to > line.from push `Decoration.replace({}).range(line.from,line.to)`. Return false. Ensure comment nodes protected in scanner already (Task 4) so no token decorations inside.
  - `createGithubHandlers(ctx)` adds `HTMLTag: (node) => decorateHtmlTag(ctx,node)`, `Comment: ...`, `CommentBlock: ...` (keep `Emoji`). `decoration-inline.js` existing `HTMLTag: () => false` must not override; remove `HTMLTag` from createInlineHandlers or ensure spread order places github handlers last.
- `inline-render.js`: handle HTMLTag nodes safely without `innerHTML`:
  - Recognize only exact whitelist regexes. For `<br>` append `document.createElement("br")`.
  - For paired tags `sub`/`sup`/`ins`: only if a matching closing HTMLTag exists later among siblings; create element with tag name (`sub`/`sup`/`ins`), append to current parent, push stack `{ tag, el }`, route subsequent gaps/wrapped nodes into `el`; on matching closing tag pop. Unmatched/other HTML tags append literal text via text node. Comments (`Comment` node) in table cells should be skipped/hidden? Optional; keep raw unless test requires; do not inject attributes/elements. Existing `<b>`/`<img>` stay literal text.
  - Make sure `appendInlineChildren` / `appendWrapped` pass mutable current container so nested emphasis inside open HTML element stays inside it.
- `editor.css`: `.cm-html-sub { font-size: .75em; vertical-align: sub; }`, `.cm-html-sup { font-size: .75em; vertical-align: super; }`, `.cm-html-ins { text-decoration: underline; }`, `.cm-line.cm-comment-hidden { display: none; }` (also `.cm-comment-hidden` if needed for line class on `.cm-line`).

- [ ] **Step 4: Run focused + regression**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/github-html.spec.js tests/github-text.spec.js tests/github-inline.spec.js tests/inline.spec.js tests/table.spec.js tests/block.spec.js`
Expected: PASS all.

- [ ] **Step 5: Commit**

```bash
git add src/domains/editor/decoration-github.js src/domains/editor/decoration-rules.js src/domains/editor/github-widgets.js src/domains/editor/inline-render.js src/domains/editor/editor.css tests/github-html.spec.js
git commit -m "feat: render safe inline html whitelist and hide html comments"
```

---

### Task 6: Standalone `doc.html` syntax guide

**Files:**
- Create: `public/doc.html`
- Create: `tests/doc.spec.js`

**Interfaces:**
- Consumes: `--md-*` token names/values from the design spec; features implemented in Tasks 1–5; existing `public/icons/icon-192.png` if an image example is needed (or inline data URI to avoid image dependency).
- Produces: `dist/doc.html` copied from `public/doc.html` by Vite; static guide with sidebar navigation and rendered examples.

- [ ] **Step 1: Write failing doc test**

Create `tests/doc.spec.js` using `pathToFileURL(path.resolve("dist/doc.html")).href` and `collectErrors`. In `page.goto(docUrl)` collect requests; assert no request URL starts with `http:`/`https:`. Assert `title` matches `/Markdown/i`, `nav.sidebar` visible, and each section id is visible: `titulos`, `formatacao-de-texto`, `citacoes`, `alertas`, `codigo`, `blocos-de-codigo`, `cores`, `links`, `imagens`, `listas`, `listas-de-tarefas`, `tabelas`, `mencoes-e-referencias`, `emojis`, `html-inline`, `comentarios-html`, `notas-de-rodape`, `mermaid`, `escapes-e-quebras`, `limitacoes`. Assert `nav.sidebar a` count ≥ 20; `pre code` count ≥ 15; `.demo h1` visible with bottom border `1px solid`; `.demo` contains text formatting examples (`strong`, `em`, `del`, `sub`, `sup`, `ins`); `.alert.alert-note`, `.alert-tip`, `.alert-important`, `.alert-warning`, `.alert-caution` each count 1; `.swatch` count ≥ 3 with first background `rgb(9, 105, 218)`; `.demo ul li` and `.demo ol li` exist; `.demo input[type="checkbox"]` count ≥ 2 with one checked; `.demo table th` and `.demo table td` exist; `.demo sup.footnote-ref` exists; `.demo .token` or equivalent shows code examples. Dark theme: read `getComputedStyle(document.body).backgroundColor` and `--md-link` before, `await page.emulateMedia({ colorScheme: "dark" })`, assert both differ. Assert `errors` empty.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build; npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/doc.spec.js`
Expected: FAIL — `dist/doc.html` does not exist / page cannot load.

- [ ] **Step 3: Build `public/doc.html`**

Create a self-contained single HTML file (lang `pt-BR`) with inline `<style>` and no scripts/external assets:
- GitHub Docs-like layout: top header with title/subtitle, left `nav.sidebar` with anchor links to all section ids above, main `main.guide` / `article` with max-width readable column, sections with heading + explanation + syntax block (`pre > code`) + rendered example inside `.demo` cards; narrow-screen single-column CSS.
- Inline stylesheet defines `:root` light `--md-*` values and dark overrides in `@media (prefers-color-scheme: dark)` exactly as spec, plus `--bg/--fg`-like page tokens; all component styles use vars. Style headings (`h1`/`h2` with bottom border), text formatting (`sub`, `sup`, `ins`), `.alert` variants with `data`/color mapping matching the five alert colors, tables (border, header bg, zebra), code blocks, inline code, `.swatch` color circles, lists, styled task checkboxes, blockquote, links, footnote styles, sidebar.
- Content in Portuguese, covering with real examples: títulos (h1-h6 + linha inferior), formatação de texto (negrito, itálico, tachado, negrito+itálico, subscrito `<sub>`, sobrescrito `<sup>`, sublinhado `<ins>`), citações e alertas (5 tipos), código inline e blocos de código (com/sem linguagem), Mermaid (exemplo de bloco + explicação/fallback), modelos de cor (HEX/RGB/HSL com `.swatch`), links/autolinks/links relativos (nota de limitação), imagens (exemplo com data URI ou `./icons/icon-192.png`), listas não ordenadas/ordenadas/aninhadas com bolinhas e hierarquia, listas de tarefas com checkboxes marcados/desmarcados, tabelas com alinhamento/zebra, menções `@usuario`/`@org/time`, referências `#123`, emojis `:smile:`/`:+1:`/`:shipit:` + subconjunto curado, HTML inline da whitelist + exemplos de segurança (tags fora da whitelist literais), comentários HTML ocultos, notas de rodapé com adaptação local (não move para o rodapé), escapes/quebra de linha (dois espaços, `\`, `<br>`), limitações GitHub-only. Mention no section that theme base follows system light/dark via tokens (no selector UI).

- [ ] **Step 4: Run focused + full suite + build check**

Run:
`npx biome ci .`
`npm run build`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js" tests/doc.spec.js`
`npx playwright test --config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js"`
Expected: doc test passes; full suite passes with zero failures; `dist/doc.html` exists.

- [ ] **Step 5: Commit**

```bash
git add public/doc.html tests/doc.spec.js
git commit -m "docs: add standalone github-style markdown syntax guide"
```

---

## Self-review notes

- Spec coverage: tokens/light-dark (Task 1), visual components/lists/checkbox (Tasks 1–2), colors/emojis (Task 3), mentions/refs/footnotes (Task 4), safe HTML/comments/br (Task 5), doc.html + limitations (Task 6).
- Interfaces verified across tasks: `github-widgets.js` is created in Task 3 and extended in Tasks 4–5; `createGithubHandlers` is created in Task 3 and extended in Task 5; `inline-render.js` is created in Task 3 and extended in Tasks 4–5; line class combination in `decorateQuoteLines` is extended in Task 2 (list) and Task 4 (footnote) — Task 4 must reuse that combined map instead of adding duplicate line decorations.
- Protected contexts (`Table`, fences, inline code, links, URLs, comments) are already excluded in Task 4 scanner; Task 5 handlers operate on parsed nodes only.
