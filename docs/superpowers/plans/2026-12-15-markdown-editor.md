# Editor Markdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um `index.html` único que edita markdown do GitHub Issues com render ao vivo na própria linha e copia sempre o markdown exato.

**Architecture:** CodeMirror 6 via ESM do esm.sh, com o markdown como fonte única. Uma `StateField` recalcula decorações a partir da árvore Lezer (`markdown({base: markdownLanguage})`): `Decoration.replace`, marcas e widgets escondem marcadores e renderizam blocos apenas fora do nó tocado pela seleção. Nenhuma conversão HTML→markdown acontece na edição ou na cópia.

**Tech Stack:** HTML/CSS/JS inline; CodeMirror 6 (`@codemirror/state@6.7.6`, `@codemirror/view@6.44.3`, `@codemirror/commands@6.11.2`, `@codemirror/language@6.13.1`, `@codemirror/lang-markdown@6.5.3`) via esm.sh; testes com `@playwright/test@1.66.0` usando Microsoft Edge instalado (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-15-markdown-editor-design.md`

## Global Constraints

- O app é um único `index.html`: CSS inline em `<style>` e JS inline em um `<script type="module">`; sem build e sem bundler.
- Imports do app somente via esm.sh com estas versões fixas:
  - `https://esm.sh/@codemirror/state@6.7.6`
  - `https://esm.sh/@codemirror/view@6.44.3`
  - `https://esm.sh/@codemirror/commands@6.11.2`
  - `https://esm.sh/@codemirror/language@6.13.1`
  - `https://esm.sh/@codemirror/lang-markdown@6.5.3`
- A extensão de linguagem é sempre `markdown({ base: markdownLanguage, addKeymap: false, pasteURLAsLink: false })`: o default de `markdown()` é CommonMark estrito (sem tabela/task/riscado/autolink), o keymap padrão auto-continua listas ao Enter e o `pasteURLAsLink` reescreve URL colada.
- O documento é markdown puro. Nenhuma decoração pode alterar o texto; a única transação que muda o texto além da digitação é o toggle de checkbox (`[ ]` ↔ `[x]`).
- Copiar (Ctrl+C, Ctrl+A/Ctrl+C ou botão "Copiar markdown") devolve o texto do documento; o documento usa `\n` internamente e CRLF colado vira `\n`.
- Widgets montam DOM com `document.createElement`/`textContent`; nunca `innerHTML` com conteúdo do usuário.
- Visual Notepad estilizado: página limpa, uma coluna de prosa, sem toolbar/sidebar/cartões/blocos; único controle visível é o botão "Copiar markdown"; claro/escuro por `prefers-color-scheme`.
- Testes: `npx playwright test` (Edge do sistema, sem baixar browser), página aberta de `file://` salvo o teste HTTP explícito; nenhum erro de console/página permitido.
- Leituras do clipboard em teste passam por `readClipboard(page)` (normaliza `\r\n` → `\n`, porque o Windows pode devolver CRLF ao ler o clipboard).
- Setext headings (`Título\n===`) ficam literais; só ATX (`#`..`######`) renderiza. Footnotes e HTML cru ficam literais (o parser padrão não tem nó de footnote). Referências do GitHub (`#123`, `@user`, `:emoji:`) ficam como texto.

## Review Focus

1. **Colar markdown do GitHub:** texto com CRLF, `<`, `&`, tabs, listas de tarefa e fences deve entrar e sair idêntico (a menos de CRLF→`\n`), sem autolink de URL colada.
2. **Cursor em constructo renderizado:** mover o cursor para dentro de heading/ênfase/link/tabela/bloco de código revela a fonte inteira do nó sem mudar o texto; clicar em checkbox alterna só o marcador e não move a seleção.
3. **Undo/redo:** Ctrl+Z após digitar e após toggle de checkbox restaura texto e render corretamente.
4. **Cópia após render:** Ctrl+A/Ctrl+C e botão copiam a fonte exata mesmo com widgets e marcadores escondidos; seleção parcial copia markdown, nunca texto renderizado de widget.
5. **Markdown incompleto ou vazio:** `**aberto`, `[x](`, tabela malformada e documento vazio não quebram nem geram widgets; documento vazio copia `""`.

---

### Task 1: Base standalone, página Notepad e clipboard

**Files:**
- Create: `index.html`
- Create: `package.json`
- Create: `playwright.config.js`
- Create: `tests/helpers.js`
- Create: `tests/base.spec.js`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `index.html` com `<button id="copy">Copiar markdown</button>`, `<div id="editor"></div>`, e `EditorView` montado com `history()`, `keymap.of([...defaultKeymap, ...historyKeymap])`, `markdown({ base: markdownLanguage, addKeymap: false, pasteURLAsLink: false })`, `EditorView.lineWrapping`.
  - `tests/helpers.js` exporta `fileUrl` (string `file://` de `index.html`), `openEditor(page)` (navega para `fileUrl` e foca `.cm-content`), `replaceDoc(page, text)` (Ctrl+A e `keyboard.insertText(text)`), `readClipboard(page)` (lê clipboard e normaliza `\r\n` → `\n`).

- [ ] **Step 1: Criar `package.json`, `playwright.config.js` e `tests/helpers.js`**

`package.json`: `"name": "markdown-editor"`, `"private": true`, `"type": "module"`, `"scripts": {"test": "playwright test"}`, devDependencies `"@playwright/test": "1.66.0"`.
`playwright.config.js`: `testDir: "./tests"`, `use: { channel: "msedge", headless: true, permissions: ["clipboard-read", "clipboard-write"] }`, `reporter: "line"`.
Helpers:

```js
export const fileUrl = pathToFileURL(path.resolve("index.html")).href;
export async function openEditor(page) {
  await page.goto(fileUrl);
  await page.locator(".cm-content").click();
}
export async function replaceDoc(page, text) {
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
}
export async function readClipboard(page) {
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
}
```

- [ ] **Step 2: Escrever os testes falhando em `tests/base.spec.js`**

Cada teste coleta `page.on("pageerror")` e `page.on("console")` erros e termina com `expect(errors).toEqual([])`:
1. Página carrega em branco: `.cm-content` visível, uma `.cm-line` vazia, botão `getByRole("button", {name: "Copiar markdown"})` visível.
2. Inserir um markdown de issue (heading, parágrafo com `**`, task list, tabela, fence) e Ctrl+A/Ctrl+C → `readClipboard(page)` igual ao texto inserido.
3. Seleção parcial: inserir `alpha beta gama`, `Control+Home`, `Shift+ArrowRight` 5 vezes, Ctrl+C → clipboard `"alpha"`.
4. Botão copia o documento inteiro (markdown com acentos e `<>&`) e o rótulo vira `"Copiado"` e volta a `"Copiar markdown"` em ~1,5 s (usar `expect(button).toHaveText("Copiar markdown", {timeout: 3000})` depois da checagem de `"Copiado"`).
5. Documento vazio: clicar no botão copia `""`.
6. Colar com CRLF: `page.evaluate(() => navigator.clipboard.writeText("# a\r\n\r\nlinha"))`, Ctrl+V, Ctrl+A/Ctrl+C → `readClipboard` igual a `"# a\n\nlinha"`.
7. Undo de digitação: `replaceDoc(page, "abc")`, inserir `"d"`, Ctrl+Z, Ctrl+A/Ctrl+C → `"abc"`.
8. HTTP: subir `http.createServer` servindo `index.html` em `127.0.0.1:0`, abrir a URL, verificar `.cm-content` e botão, fechar o servidor em `finally`.

- [ ] **Step 3: Rodar e confirmar falha**

Run: `npx playwright test tests/base.spec.js --reporter=line`
Expected: FAIL porque `index.html` não existe.

- [ ] **Step 4: Implementar `index.html`**

Estrutura: `<button id="copy" type="button">Copiar markdown</button>`, `<div id="editor"></div>`, `<style>` com variáveis CSS para claro e `@media (prefers-color-scheme: dark)`, e `<script type="module">` com os imports fixos e o editor. Detalhes fixos:
- `doc: ""`, extensões conforme Interfaces; `view.focus()` ao montar.
- Botão: `navigator.clipboard.writeText(view.state.doc.toString())`; durante a promise e por 1500 ms o rótulo é `"Copiado"` (sem cliques duplicados criando timers concorrentes).
- Layout: `.cm-editor` altura mínima 100vh; `.cm-scroller` com fonte sans de sistema, `font-size: 16px`, `line-height: 1.65`, coluna de leitura `max-width: 820px` centralizada com padding confortável; botão fixo no canto superior direito, discreto; `caret-color` visível; sem gutter/linhas.
- `EditorView.theme` não é necessário; estilizar `.cm-editor`, `.cm-content`, `.cm-line` no `<style>` (CodeMirror usa `white-space: pre-wrap` com `lineWrapping`).

- [ ] **Step 5: Rodar e confirmar sucesso**

Run: `npx playwright test tests/base.spec.js --reporter=line`
Expected: PASS (8 testes).

- [ ] **Step 6: Commit**

```bash
git add index.html package.json package-lock.json playwright.config.js tests/helpers.js tests/base.spec.js
git commit -m "feat: add standalone markdown editor base with exact clipboard copy"
```

---

### Task 2: Live preview inline (headings, ênfase, código inline, links, imagens)

**Files:**
- Modify: `index.html`
- Create: `tests/inline.spec.js`

**Interfaces:**
- Consumes: editor e helpers da Task 1.
- Produces (dentro do módulo de `index.html`):
  - `selectionTouches(state, from, to): boolean` — verdadeiro se alguma range de `state.selection.ranges` satisfaz `r.from <= to && r.to >= from`.
  - `getTree(state)` — `ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state)`.
  - `buildDecorations(state): DecorationSet` — percorre a árvore Lezer com um walker recursivo (TreeCursor) e monta `Decoration.set(ranges, true)`.
  - `livePreview` — `StateField<DecorationSet>` com `provide: f => EditorView.decorations.from(f)`; recalcula em `tr.docChanged || tr.selection`.
  - `ImageWidget extends WidgetType` (inline) — `<img class="cm-image" src alt loading="lazy">`, `eq` compara src e alt.
  - Classes CSS: `.cm-heading`, `.cm-h1`..`.cm-h6` (line decorations), `.cm-strong`, `.cm-em`, `.cm-strike`, `.cm-inline-code`, `.cm-link`, `.cm-image`.

- [ ] **Step 1: Escrever os testes falhando em `tests/inline.spec.js`**

Usar `replaceDoc(page, doc + "\n\nfim")` e `Control+End` (cursor na linha sentinela `fim`) para que as linhas anteriores fiquem renderizadas. Testes:
1. Inline básico renderizado: doc com `# Titulo`, `**forte**`, `*enfase*`, `~~riscado~~`, `` `codigo` ``. As linhas renderizadas não contêm os marcadores (`**`, `~~`, backticks, `# `), e existem `.cm-heading.cm-h1`, `.cm-strong`, `.cm-em`, `.cm-strike`, `.cm-inline-code` com os textos certos. Texto da linha do heading sem o `# `.
2. Revelação da linha ativa: com o cursor na sentinela o marker está escondido; `Control+Home` seguido de setas até a linha do heading mostra `# Titulo` na `.cm-line` e mantém a classe `.cm-heading`; as outras linhas continuam renderizadas.
3. Ênfase multi-linha (`**forte\ncontinua**`): com cursor na sentinela, os marcadores somem nas duas linhas e ambas têm `.cm-strong`; levar o cursor para o meio da primeira linha mostra `**` nas duas linhas; sair volta a esconder.
4. Links: `[texto](https://ex.com)` renderiza só `texto` com `.cm-link` (a URL não aparece no DOM da linha); `[texto][ref]` idem; `[ref]` sozinho fica literal; cursor na linha revela a fonte completa. URL solta `https://auto.example` recebe `.cm-link` e continua visível; `<https://x.com>` renderiza `https://x.com` sem `<`/`>`.
5. Imagem: `![alt](x.png)` com cursor na sentinela renderiza `img.cm-image` com `src="x.png"` e `alt="alt"`; cursor na linha mostra o literal `![alt](x.png)` e nenhum `img.cm-image`.
6. Sintaxe incompleta `**aberto`, `*solto`, `` `sem-fim `` e `[texto](` com cursor na sentinela não gera `.cm-strong`/`.cm-em`/`.cm-inline-code`/`.cm-link` e o texto literal permanece na linha.
7. Setext (`Titulo\n===`) fica literal: linha contém `===`, sem `.cm-heading`.
8. Cópia após render: Ctrl+A/Ctrl+C com o doc cheio de construtos renderizados devolve o texto original exato.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/inline.spec.js --reporter=line`
Expected: FAIL nas asserções de render (texto ainda mostra marcadores).

- [ ] **Step 3: Implementar a extensão live preview inline**

- Importar `ensureSyntaxTree, syntaxTree` de `@codemirror/language@6.13.1`; adicionar `livePreview` às extensões do editor.
- Regra de unidade: para cada nó, se `selectionTouches(state, node.from, node.to)` → ramo "fonte": mostrar o texto do nó com estilo básico (marca de estilo no nó inteiro onde couber) e não esconder nenhum marcador nem recursar em filhos; senão → ramo "render".
- ATXHeading1..6: sempre line decoration `.cm-heading` + `.cm-hN` na linha do nó; no ramo render esconder `HeaderMark` e um espaço seguinte, se houver (`from: mark.from, to: doc.sliceString(mark.to, mark.to + 1) === " " ? mark.to + 1 : mark.to`).
- Emphasis: ramo render esconde os `EmphasisMark` filhos (replace sem widget), marca o interior com `.cm-em` e recursa nos filhos internos; ramo fonte marca o nó inteiro com `.cm-em`.
- StrongEmphasis → `.cm-strong`; Strikethrough → `.cm-strike` (mesmas regras; StrikethroughMark para os marcadores).
- InlineCode → esconde os `CodeMark`, marca o interior com `.cm-inline-code`; ramo fonte marca o nó inteiro com `.cm-inline-code`.
- Link: se o label entre o primeiro `[` e o `]` seguinte for vazio, deixar literal. Ramo render: esconde `[node.from, labelFrom)` e `[labelTo, node.to)` (pega `](url)`, `[ref]` ou `(url)`), marca o label com `.cm-link` e recursa nos filhos inline contidos no label. Nós `LinkMark`, `URL`, `LinkLabel`, `LinkTitle` não geram decoração própria.
- Image: ramo render substitui o nó inteiro por `ImageWidget` inline; `src` = texto do filho `URL`; `alt` = texto entre `![` e o `]` (fallback `""`); sem `URL` → literal.
- Autolink (`<url>`): ramo render esconde o primeiro e o último `LinkMark` e marca o `URL` interno com `.cm-link`; ramo fonte literal.
- `URL` filho direto de Paragraph (autolink GFM): marca `.cm-link`.
- `HTMLTag`, `HTMLBlock` e demais nós: sem decoração (literal).
- CSS: `.cm-strong{font-weight:700}`, `.cm-em{font-style:italic}`, `.cm-strike{text-decoration:line-through}`, `.cm-link{color:var(--link);text-decoration:underline;text-underline-offset:2px}`, `.cm-inline-code{font-family:var(--mono);background:var(--code-bg);border-radius:4px;padding:1px 4px;font-size:.92em}`, `.cm-image{max-width:100%;height:auto;vertical-align:middle;border-radius:4px}`, `.cm-heading{font-weight:700;line-height:1.3}`, `.h1{font-size:1.8em}`…`.h6{font-size:1em}` com margem em cima/baixo por linha (ex.: `padding-top`).

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/inline.spec.js tests/base.spec.js --reporter=line`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/inline.spec.js
git commit -m "feat: render inline markdown live with active-unit source reveal"
```

---

### Task 3: Live preview de blocos (listas, tasks, citações, código, hr)

**Files:**
- Modify: `index.html`
- Create: `tests/block.spec.js`

**Interfaces:**
- Consumes: `selectionTouches`, `getTree`, `buildDecorations`, `livePreview` da Task 2.
- Produces (dentro do módulo):
  - `TaskCheckboxWidget extends WidgetType` — `<input type="checkbox" class="cm-task-checkbox" aria-label="Tarefa concluída">`; `checked` = caractere na posição `markerPos + 1` é `x` ou `X`; `eq` compara `checked` e posição.
  - `CodeBlockWidget extends WidgetType` — `info: string`, `code: string`; DOM `<pre class="cm-code-block">` com `<span class="cm-code-lang">` (só se `info` não vazio, `info.trim()`) e `<code>` com `textContent = code`; `eq` compara info e code; `ignoreEvent` retorna `true`.
  - `BulletWidget` inline — `<span class="cm-bullet">•</span>`.
  - Classes: `.cm-bullet`, `.cm-blockquote`, `.cm-blockquote-1..3`, `.cm-code-block`, `.cm-code-lang`, `.cm-hr`.
  - `collectHiddenBlocks(state): Array<{from: number, to: number, deco: Decoration}>` — pré-passo que devolve os ranges de linhas inteiras e a `Decoration.replace({block: true})` de cada bloco que será substituído (FencedCode nesta task; Table na Task 4); usado por `buildDecorations` para não emitir decorações que cruzem esses ranges.

- [ ] **Step 1: Escrever os testes falhando em `tests/block.spec.js`**

1. Lista com bullets: `- um\n- dois` + sentinela; com cursor na sentinela, linhas mostram `• um`/`• dois` com `.cm-bullet` e não mostram `- `. `Control+Home` (Home no início da linha) mostra `- um` e nenhum `.cm-bullet` na linha.
2. Lista ordenada `1. um\n2. dois`: números continuam visíveis, sem `.cm-bullet`.
3. Task list renderizada: `- [ ] aberta\n- [x] feita` + sentinela; sem `[ ]`/`[x]`/`-` no texto das linhas; existem 2 `input.cm-task-checkbox`, o primeiro desmarcado e o segundo marcado.
4. Toggle de checkbox: clicar no primeiro checkbox muda a fonte para `- [x] aberta` (verificar com Ctrl+A/Ctrl+C) e **não** move a seleção: a linha continua renderizada (sem `[x]` no texto, checkbox marcado). Ctrl+Z restaura `- [ ] aberta` e o checkbox desmarcado.
5. Citação: `> cita\n>> aninhada` + sentinela; linhas sem `>`, com `.cm-blockquote`; a aninhada tem `.cm-blockquote-2`; `Control+Home` revela `>`.
6. Bloco de código: fence ```` ```js\nconst a = 1;\n``` ```` + sentinela; existe `pre.cm-code-block` com `code` texto `const a = 1;` e `.cm-code-lang` texto `js`; nenhuma `.cm-line` contém crases. Clicar no `pre.cm-code-block` mostra as linhas com crases, remove o widget e a linha do cursor está no range do bloco.
7. Nested: fence dentro de `> ` com sentinela; rendered mostra `pre.cm-code-block` com o código sem os prefixos `> `; clicar no bloco revela as crases só do bloco (widget some) e as linhas reveladas têm `.cm-blockquote` (a barra da citação); a linha de citação fora do bloco continua com `.cm-blockquote` durante o render.
8. Fence com `<script>alert(1)</script>` no corpo: `pre.cm-code-block code` tem `textContent` com o texto literal, nenhum elemento `script` dentro do widget, sem erros de página.
9. HR: `---` + sentinela mostra `.cm-hr`; `Control+Home` revela `---` e remove `.cm-hr`.
10. Cópia após render: doc com lista, task, citação, fence e hr + Ctrl+A/Ctrl+C → fonte original exata.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/block.spec.js --reporter=line`
Expected: FAIL (blocos ainda literais).

- [ ] **Step 3: Implementar blocos em `buildDecorations` e widgets**

- BulletList → `ListMark` filho de ListItem sem `Task`: se `selectionTouches` no mark → literal; senão replace por `BulletWidget`.
- Task: marcar o `Task` como unidade do `TaskMarker`. Se `selectionTouches` no `TaskMarker` → literal. Senão: replace do `TaskMarker` por `TaskCheckboxWidget` (usar `getPos` do widget para a posição; `toDOM(view, getPos)`); o `ListMark` anterior do mesmo ListItem (quando o Task ainda renderiza) é escondido junto com o espaço seguinte, sem bullet. Checkbox: `mousedown` com `preventDefault()` (mantém seleção/foco), `click` faz `view.dispatch({changes: {from: pos, to: pos + 3, insert: atual === "[ ]" ? "[x]" : "[ ]"}})`; se `getPos()` retornar null, ignorar. `ignoreEvent` retorna `true`.
- OrderedList: `ListMark` fica visível, sem decoração.
- Blockquote: para cada linha entre `lineAt(node.from).from` e `lineAt(node.to).to`, adicionar `Decoration.line({class: "cm-blockquote cm-blockquote-N"})` com N = profundidade de Blockquote (1..3, cap em 3, contando ancestrais Blockquote); `QuoteMark` é ocultado (replace sem widget do mark + espaço seguinte, se houver) quando não tocado, literal quando tocado.
- FencedCode: unidade única. Se selecionado → sem decorações dentro (fonte literal; manter apenas line decorations de ancestral, ex. blockquote). Senão → `Decoration.replace({widget: new CodeBlockWidget(info, code), block: true})` substituindo as **linhas inteiras** (`doc.lineAt(node.from).from` até `doc.lineAt(node.to).to`), o que em citação/lista esconde junto o prefixo `> `/indentação naquelas linhas; `info` = texto do filho `CodeInfo` ou `""`; `code` = texto dos filhos `CodeText` (concatenados, ignorando `QuoteMark` filhos, que existem quando o fence está em citação) ou `""`. O widget recebe clique no root (`click`): `const pos = getPos(); if (pos != null) { view.dispatch({selection: {anchor: pos + 1}, scrollIntoView: true}); view.focus(); }`.
- Evitar decoração sobreposta a bloco substituído: `collectHiddenBlocks(state)` roda antes do walker e coleta `{from, to, deco}` dos blocos que serão substituídos. O walker ignora esses nós (FencedCode, e Table na Task 4) e nenhuma decoração de ancestral pode cruzar um range oculto (pular line decoration de Blockquote em linhas ocultas e pular QuoteMark cujo range cai em linha oculta; decorações inline que cruzariam o range também são puladas). Os `deco` coletados entram no `Decoration.set` final. Assim a citação fora do bloco continua com barra e marcadores renderizados.
- HorizontalRule: se não tocado → replace do nó por widget inline `<span class="cm-hr"></span>`; se tocado → literal. CSS `.cm-hr{display:block;border-top:1px solid var(--border);margin:.6em 0;height:0}`.
- Table permanece sem tratamento nesta task.
- CSS: `.cm-bullet{display:inline-block;width:1ch;color:var(--muted)}` (sem espaço extra: o espaço após o `-` no texto já existe); `.cm-blockquote{border-left:3px solid var(--border);padding-left:14px;color:var(--muted)}`, `.cm-blockquote-2{padding-left:28px}` (ajustar para o padding não empilhar errado: usar `border-left` + `padding-left` só na classe de maior profundidade ou margem); `.cm-code-block{font-family:var(--mono);background:var(--code-bg);border-radius:8px;padding:12px 14px;margin:8px 0;overflow-x:auto;white-space:pre;font-size:.9em;line-height:1.55}`, `.cm-code-lang{display:block;font-size:.72em;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px}`; `.cm-task-checkbox{vertical-align:middle;margin:0 6px 2px 0;accent-color:var(--accent);cursor:pointer}`.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/block.spec.js tests/inline.spec.js tests/base.spec.js --reporter=line`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/block.spec.js
git commit -m "feat: render lists, task checkboxes, quotes, code blocks and rules live"
```

---

### Task 4: Live preview de tabelas

**Files:**
- Modify: `index.html`
- Create: `tests/table.spec.js`

**Interfaces:**
- Consumes: `selectionTouches`, `getTree`, `buildDecorations`, `livePreview`, `collectHiddenBlocks` da Task 3, e `markdownLanguage` já importado de `@codemirror/lang-markdown@6.5.3`.
- Produces:
  - `renderInline(text: string): DocumentFragment` — renderiza markdown inline em DOM seguro (textContent): StrongEmphasis→`strong`, Emphasis→`em`, Strikethrough→`del`, InlineCode→`code`, Link (label não vazio)→`span.cm-link` com o label, Image→`img.cm-image`, Autolink/URL→`span.cm-link` com a URL; demais nós/texto literal.
  - `TableWidget extends WidgetType` — `rows` (cabeçalho e corpo como listas de strings de célula), `alignments`; DOM `div.cm-table-wrap > table.cm-table` com `thead > tr > th` e `tbody > tr > td`; células preenchidas com `renderInline(cellText)`; `eq` estrutura + alinhamentos; clique no root revela a fonte como no `CodeBlockWidget`.
  - Classes: `.cm-table-wrap` (overflow-x auto), `.cm-table` (border-collapse, th/td com borda e padding).

- [ ] **Step 1: Escrever os testes falhando em `tests/table.spec.js`**

1. Tabela renderizada:

```markdown
| a | b |
| --- | --- |
| 1 | 2 |

fim
```

Com cursor em `fim`: existe `table.cm-table`, `th` com textos `a`/`b`, `td` com `1`/`2`; nenhuma `.cm-line` contém `|`.
2. Células com inline: `| **forte** | \`codigo\` | [link](https://x.com) |` (3 colunas) → célula 1 tem `strong` "forte", célula 2 tem `code` "codigo", célula 3 tem `.cm-link` "link" sem `href`; célula `![alt](x.png)` contém `img.cm-image` com alt `alt`.
3. Alinhamento: delimitador `| :--- | :---: | ---: |` → `th`/`td` das colunas com `style.textAlign` `left`, `center`, `right`.
4. Revelação da tabela inteira: clicar em `table.cm-table` remove o widget e mostra todas as linhas da tabela como fonte (com `|`) e o cursor dentro do range; mover o cursor para `fim` (`Control+End`) renderiza a tabela de novo.
5. Tabela malformada (`| a | b |\n| 1 | 2 |`, sem linha de delimitador) fica literal, sem `table.cm-table`.
6. Célula com HTML `<b>x</b>` e `<img src=x onerror=...>` fica texto, sem elementos `b`/`img` injetados na célula e sem erros de página.
7. Cópia após render com tabela + outros blocos: Ctrl+A/Ctrl+C → fonte original exata.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/table.spec.js --reporter=line`
Expected: FAIL (tabela ainda literal).

- [ ] **Step 3: Implementar `renderInline` e `TableWidget`**

- `renderInline(text)`: `const tree = markdownLanguage.parser.parse(text);` percorrer com TreeCursor; para cada nó inline conhecido construir o elemento e recursar nos filhos; texto fora de nós conhecidos vira `document.createTextNode(texto)`. Para InlineCode/Link/Autolink, o texto do label/URL sai de `text.slice(from, to)` menos os marcadores. Nunca usar `innerHTML`.
- `Table`: unidade única; se `selectionTouches(state, node.from, node.to)` → fonte literal, sem decoração; senão `Decoration.replace({widget: new TableWidget(...), block: true})` de `lineAt(node.from).from` a `lineAt(node.to).to` (linhas inteiras, incluindo prefixo de citação/indentação), entrando no pré-passo `hiddenBlockRanges` como o FencedCode. Cabeçalho = `TableHeader` (filhos `TableCell`); corpo = cada `TableRow`; `TableCell` texto = `doc.sliceString(cell.from, cell.to)`. Alinhamentos = ler a segunda linha do nó (`doc.lineAt(doc.lineAt(node.from).number + 1).text`), remover prefixo de citação no início (`/^(\s*>\s*)+/`) e dividir por `|` (descartando primeiro/último vazios), trim; começa e termina com `:` → `center`; só termina → `right`; só começa → `left`; senão `null`. Colunas além do header: ignorar; células faltantes: `""`.
- Clique do root do widget: igual ao `CodeBlockWidget` (seleção em `pos + 1`, `scrollIntoView: true`, `focus()`); `ignoreEvent` retorna `true`.
- CSS: `.cm-table-wrap{overflow-x:auto;margin:10px 0}`, `.cm-table{border-collapse:collapse;font-size:.95em;min-width:50%}`; `.cm-table th,.cm-table td{border:1px solid var(--border);padding:6px 12px;text-align:left;vertical-align:top}`; `.cm-table th{background:var(--code-bg);font-weight:700}`; `.cm-table td > *:first-child{margin-top:0}`.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test --reporter=line`
Expected: PASS (todos os arquivos de teste: base, inline, block, table).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/table.spec.js
git commit -m "feat: render GFM tables live with inline cell markdown and alignment"
```
