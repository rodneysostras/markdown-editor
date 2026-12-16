# Índice lateral de títulos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um painel lateral esquerdo estilo Word, oculto por padrão e aberto por um ícone no topo, que lista os títulos do markdown em árvore e rola até a seção ao clicar num item.

**Architecture:** Continua um único `index.html`. Os títulos saem da árvore Lezer já usada pelo live preview (`ATXHeading1..6`), viram DOM seguro (`ul.outline-tree > li > button.outline-item`) num `<nav>` que ocupa 260px no layout e empurra a área do editor (`margin-left` animado), mantendo a coluna de prosa centralizada na área restante; um listener de mudança do documento recalcula o índice, e o clique usa `EditorView.scrollIntoView(pos, {y: "start"})` sem tocar na seleção.

**Tech Stack:** HTML/CSS/JS inline em `index.html`; imports CodeMirror 6 já fixados via esm.sh (nenhum novo); testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-16-outline-navigation-design.md`

## Global Constraints

- App único `index.html` (CSS inline `<style>`, JS inline um `<script type="module">`); sem build/bundler; sem novas dependências/imports além dos já fixados (`@codemirror/state@6.7.6`, `view@6.44.3`, `commands@6.11.2`, `language@6.13.1`, `lang-markdown@6.5.3`).
- O markdown é a fonte; o índice nunca altera o texto nem a cópia exata; preview/cópia/drop/auto-save atuais (65 testes) não podem regredir.
- DOM do índice sempre por `createElement`/`textContent` (nunca `innerHTML` com conteúdo do documento; o SVG do ícone é constante autoral no HTML).
- Valores exatos:
  - Botão `<button id="outline-toggle" type="button" aria-label="Índice" aria-controls="outline" aria-expanded="false" title="Índice">` com SVG inline estático `aria-hidden="true"`.
  - Painel `<nav id="outline" aria-label="Índice" aria-hidden="true" inert></nav>`; fechado = sem classe `.open`, `inert` presente, `aria-hidden="true"`, botão `aria-expanded="false"`; aberto = `.open`, sem `inert`, `aria-hidden="false"`, `aria-expanded="true"`.
  - Estrutura: `<ul class="outline-tree">` raiz; cada item `<li><button type="button" class="outline-item" data-pos="<número>">rótulo</button>` (+ `<ul class="outline-tree">` filho quando houver filhos); vazio: `<p class="outline-empty">Sem títulos</p>`.
  - Estilo e layout: `#outline` fixo à esquerda, largura 260px, altura da janela, fundo/tinta do tema, borda direita `1px solid var(--border)`, rolagem própria, `z-index` acima do editor (mas nunca sobrepõe texto porque o editor é empurrado); botão fixo no topo esquerdo; `#status` deslocado para a direita do botão; visual Notepad, claro/escuro via variáveis `prefers-color-scheme` existentes. Layout que empurra: `#editor { transition: margin-left 0.18s ease; }` e, com o índice aberto (ex.: classe `outline-open` no `body`), `#editor { margin-left: 260px; }`; fechado `margin-left: 0`. A área do editor passa a ser `largura da janela − 260px`; `.cm-content` continua `max-width: 820px; margin: 0 auto` dentro dela: em janela larga mantém 820px (só desloca), em janela estreita encolhe dividindo o espaço. Sem sobreposição; sem rolagem horizontal da página.
- Hierarquia: para cada título na ordem, pilha de níveis; pop enquanto topo.nível >= nível atual; pai = topo restante ou raiz; H2→H4 aninha H4 no H2. Itens com rótulo vazio após trim são ignorados.
- Rótulo: texto do título sem `HeaderMark` e sem marcadores inline (`EmphasisMark`, `StrikethroughMark`, `CodeMark`, `LinkMark`, `LinkTitle`, `LinkLabel`, `URL` — exceto `URL` dentro de `Autolink`, que aparece); texto bruto entre os nós é preservado (gaps), espaços colapsados `\s+` → " " e trim. Setext e cercas de código não entram.
- Atualização: recalcular ao criar a view, em todo `update.docChanged` (digitação, colar, undo/redo, checkbox) e explicitamente após abrir arquivo (`view.setState` no pipeline de drop). Estado aberto/fechado não muda ao recalcular. Sem persistência.
- `Escape` fecha o painel somente se estiver aberto e o diálogo `#unsaved-dialog` não estiver aberto; não fecha por clique fora; clicar em item não fecha.
- Clique em item (Task 2): `view.focus()` primeiro, depois `view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) })`; não mudar `selection`; foco permanece no editor; título continua renderizado.
- Viewport (Task 2): `.cm-editor { height: 100vh; }` (substitui `min-height: 100vh`) e `.cm-content` mantém `min-height: 100vh`; corpo sem rolagem próprio (`html, body { height: 100%; overflow: hidden; }` ou equivalente que deixe `.cm-scroller` ser o único scroller); `#status`, `#copy`, `#outline`, `#outline-toggle` continuam fixos.
- Testes: `@playwright/test` Edge (`channel: "msedge"`), sem baixar browser; página de `file://`; cada teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`; output pristine. Não commitar `.superpowers/`.

## Review Focus

1. **Rótulos e segurança:** títulos com `**negrito**`, `*itálico*`, `~~riscado~~`, `` `código` ``, links `[texto](url)`/`[texto][ref]`, imagem `![alt](url)`, autolink `<https://x>` e `## Fim ##` viram rótulo limpo (sem marcadores/URL de link, alt da imagem, URL do autolink, sem `#` final); `<img onerror>`/HTML no título aparecem como texto, sem elementos injetados nem innerHTML. Cobertura: Task 1 teste 4.
2. **Hierarquia:** H1→H3→H2→H4 e títulos irmãos/repetidos aninham no ancestral mais próximo de nível menor (pulos de nível e pop da pilha); mudanças ao vivo reorganizam a árvore. Cobertura: Task 1 testes 3 e 7.
3. **Layout que empurra e centraliza:** índice aberto ocupa 260px à esquerda e o editor começa depois dele (sem sobrepor o texto); largura larga mantém a coluna em 820px centralizada na área restante; largura estreita encolhe a coluna dividindo o espaço; fechar devolve a coluna ao centro da janela; sem rolagem horizontal da página. Cobertura: Task 1 testes 10 e 11.
4. **Navegação sem mexer no cursor:** clicar num item rola o título ao topo de `.cm-scroller` mantendo a seleção/cursor exatamente onde estavam (título continua renderizado sem `#`), o painel segue aberto e o foco volta ao editor: digitar continua do cursor antigo. Cobertura: Task 2 testes 1 e 2.
5. **Sincronização ao vivo, cercas/Setext e regressão:** painel aberto acompanha edição e undo, alterna "Sem títulos" ↔ itens, e reflete o documento aberto por drop (`view.setState`) preservando o estado aberto; Escape não fecha o diálogo nem o painel fora de contexto; linhas `#` em cerca e Setext ficam fora; cópia exata e os 65 testes anteriores passam após scroller de viewport. Cobertura: Task 1 testes 2, 5–9 e suíte completa nas duas tasks.

---

### Task 1: Painel, ícone, árvore de títulos, rótulos e atualização ao vivo

**Files:**
- Modify: `index.html`
- Create: `tests/outline.spec.js` (Task 1 tests; Task 2 adds tests here)

**Interfaces:**
- Consumes: `view`, `editorExtensions`, `ensureSyntaxTree`/`syntaxTree`, `markdownLanguage`, helpers de `tests/helpers.js`, pipeline `openDroppedFile` (`index.html`).
- Produces (HTML/CSS em `index.html`):
  - `#outline-toggle` e `#outline` (markup/atributos exatos acima); `#status` reposicionado à direita do botão.
  - CSS do painel/botão/árvore com `.open`, `.outline-tree`, `.outline-item`, `.outline-empty`; itens com indentação/estilo Notepad e foco visível.
- Produces (módulo de `index.html`):
  - `const OUTLINE_SKIP = new Set(["EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "LinkTitle", "LinkLabel", "URL"])` (com exceção de `URL` dentro de `Autolink`).
  - `function headingLabel(node, doc): string` — coleta gaps de texto entre filhos recursivamente, pulando `HeaderMark` e `OUTLINE_SKIP` (e seus subranges); `URL` é incluído somente quando o pai é `Autolink`; colapsa espaços e faz trim.
  - `function outlineHeadings(state): Array<{level: number, text: string, pos: number}>` — percorre `ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state)` procurando `ATXHeading1..6`; `level` = dígito do nome; ignora rótulo vazio.
  - `function renderOutline(): void` — monta a árvore em `#outline` via DOM seguro; botão de item recebe `data-pos = String(pos)`; estado vazio com `Sem títulos`; preserva o estado aberto/fechado.
  - `function setOutlineOpen(open: boolean): void` — aplica `.open`, `inert`, `aria-hidden`, `aria-expanded`.
  - Listener de clique no toggle; listener `keydown` em `document` para `Escape`; chamada a `renderOutline()` no `EditorView.updateListener` quando `update.docChanged`, após criar a view e após `view.setState` em abertura de arquivo bem-sucedida.

- [ ] **Step 1: Escrever testes falhando em `tests/outline.spec.js`**

Cada teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`. Helper local `toggle = (page) => page.getByRole("button", { name: "Índice" })`. Testes:
1. Oculto por padrão: com doc `# Um`, ao abrir o editor o botão "Índice" está visível com `aria-expanded="false"`, `#outline` existe anexado com `aria-hidden="true"` e classe sem `open`, `inert` presente, e há 1 `.outline-item` renderizado (prova que o item existe) porém não visível (`toBeHidden`).
2. Abrir/fechar e Escape: com doc `# Um\n\n## Dois`, clicar no botão → `#outline` visível com `.open`, `aria-expanded="true"`, `aria-hidden="false"`, sem `inert`; pressionar `Escape` → painel oculto, `aria-expanded="false"`, `inert` e `aria-hidden="true"` de volta; clicar de novo abre.
3. Hierarquia: doc com `# Um`, `## Dois`, `### Três`, `## Outro`, `# Novo`, `### Neto`, `## Outro 2`; abrir índice. `#outline ul.outline-tree` com classes exatas dos itens: `<ul class="outline-tree">` raiz tem botões diretos `["Um", "Novo"]` (filhos diretos `:scope > li > button.outline-item`); o `li` de "Um" contém um `ul.outline-tree` cujos botões diretos são `["Dois", "Outro"]`; o `li` de "Dois" contém `["Três"]`; o de "Outro" não tem `ul` filho; o de "Novo" contém `["Neto", "Outro 2"]`. Verificar `data-pos` crescente e correspondente à posição do heading no doc (ex.: primeiro `"0"`).
4. Rótulos limpos e seguros: doc com `## **Negrito** e [link](https://x.com) ~~riscado~~`, `` ### Use `código` `` , `#### ![alt da imagem](x.png) e <https://auto.example>`, `## Fim ##`, e um título com texto `## <img src=x onerror=alert(1)>`; abrir índice. Rótulos esperados, em ordem: `"Negrito e link riscado"`, `"Use código"`, `"alt da imagem e https://auto.example"`, `"Fim"`, `"<img src=x onerror=alert(1)>"` (texto literal); nenhum elemento `img` dentro de `#outline`; fonte do documento e cópia (Ctrl+A/Ctrl+C) exatamente iguais ao texto inserido.
5. Atualização ao vivo (digitar e undo): doc `# Um`; abrir índice → `["Um"]`. Focar `.cm-content`, `Control+End`, **esperar >600 ms** (`waitForTimeout(650)`) antes de inserir `"\n\n## Dois"` (separa os grupos de undo do CodeMirror), inserir → índice mostra "Dois" aninhado em "Um" sem perder o estado aberto; focar `.cm-content`, `Control+Z` → remove "Dois" do índice e a cópia do doc volta a `# Um`; digitar só texto sem `#` não cria item (conferir que o texto entrou no doc via Ctrl+A/Ctrl+C).
6. Vazio ↔ títulos: doc vazio; abrir índice → `#outline .outline-empty` com texto `"Sem títulos"` e nenhum `.outline-item`; fechar, digitar `# Voltou` no editor, abrir de novo → item `"Voltou"` e sem `.outline-empty`.
7. Cercas, Setext e título vazio: doc com bloco ```` ```\n# não é título\n``` ````, um Setext `Título\n===`, headings sem rótulo `##   ` e `###`, e `# Real`; abrir índice → apenas `["Real"]`.
8. Abertura por arquivo atualiza o índice: usar `installDropStub`/`dropFile` (helpers existentes), abrir o painel no doc vazio (mostra `Sem títulos`), dropar `notas.md` com `# Abrir\n\n## Sub` → índice aberto passa a mostrar "Abrir" com filho "Sub", sem `Sem títulos`, status do arquivo salvo e sem erros.
9. Escape não interfere no diálogo: com texto digitado e painel fechado, dropar `notas.md` (com `installDropStub`) → diálogo `#unsaved-dialog` aberto; `Escape` fecha somente o diálogo (conteúdo atual permanece; painel continua fechado); em seguida abrir o índice e `Escape` fecha o índice.
10. Layout empurra em janela larga: `page.setViewportSize({width: 1440, height: 900})`, doc curto `# Um\n\nTexto curto.`, cursor no fim (`Control+End`). Fechado: `.cm-content` com largura ~820px e centro x ~= 720 (janela inteira), `#outline` oculto. Abrir: `#outline` visível com box à esquerda (right edge ~260px); `.cm-content` continua com largura ~820px (tolerância 2px), seu centro x ~= 850 (`260 + (1440-260)/2`), bbox.x >= 260 (não sobrepõe o painel); `#editor` deslocado (`boundingBox().x` ~= 260 ou `marginLeft` computado "260px"); sem rolagem horizontal (`document.documentElement.scrollWidth <= window.innerWidth`). Fechar: centro volta a ~720.
11. Layout divide o espaço em janela estreita: `page.setViewportSize({width: 760, height: 900})`, mesmo doc curto. Fechado: `.cm-content` ocupa a largura da janela (~760px, tolerância 2px). Abrir: `.cm-content` largura ~500px (`760 - 260`, tolerância 3px), `bbox.x` ~= 260 (>= 260, sem sobrepor o painel), borda direita <= 760; centro x ~= 510 (`260 + 250`); fechar restaura largura ~760px e centro ~380.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/outline.spec.js --reporter=line`
Expected: FAIL (não existe botão/painel de índice).

- [ ] **Step 3: Implementar em `index.html`**

- HTML/CSS: adicionar botão/ícone e `<nav id="outline">`; reposicionar `#status`; estilos do painel, árvore, botão e vazio conforme Global Constraints; sem innerHTML para dados. Layout que empurra: `#editor { transition: margin-left 0.18s ease; }`; `body.outline-open #editor { margin-left: 260px; }`; painel fixo deslizando por `transform` sem sobrepor o texto (editor começa em x=260 quando aberto); `html, body` sem rolagem horizontal (`overflow-x: hidden` ou equivalente).
- JS: implementar `headingLabel`, `outlineHeadings`, `renderOutline`, `setOutlineOpen` e listeners (toggle, Escape condicionado a `!unsavedDialog.open`, `update.docChanged`). `setOutlineOpen` também alterna `outline-open` no `body` para empurrar o editor. Chamar `renderOutline()` após criar `view` e após `view.setState` bem-sucedido em `openDroppedFile`; o índice inicia fechado. Funções podem ser declaradas antes de `view`/`unsavedDialog` (hoisting de function declarations); só referenciar `unsavedDialog` dentro do listener.
- Sem navegação por clique nesta task (os botões têm `data-pos`; Task 2 liga o clique).

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/outline.spec.js tests/base.spec.js tests/inline.spec.js tests/block.spec.js tests/table.spec.js tests/file-drop.spec.js tests/autosave.spec.js --reporter=line`
Expected: PASS (65 atuais + 11 novos = 76).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/outline.spec.js
git commit -m "feat: add hidden left outline panel with heading tree and live updates"
```

---

### Task 2: Navegação por clique até a seção e scroller de viewport

**Files:**
- Modify: `index.html`
- Modify: `tests/outline.spec.js`

**Interfaces:**
- Consumes: `#outline`, `button.outline-item[data-pos]`, `outlineHeadings`, `renderOutline`, `setOutlineOpen`, `view` da Task 1.
- Produces:
  - CSS de viewport (`Global Constraints`): `.cm-editor` com `height: 100vh`, `.cm-content` com `min-height: 100vh`, html/body sem rolagem própria.
  - Listener de clique delegado em `#outline`: se o alvo (ou ancestral via `closest(".outline-item")`) for um item, ler `Number(item.dataset.pos)`; se não for número finito dentro de `0..view.state.doc.length`, ignorar; `const line = view.state.doc.lineAt(pos);` `view.focus();` `view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) });` — sem mudar `selection`, sem fechar o painel.

- [ ] **Step 1: Escrever testes falhando em `tests/outline.spec.js`**

Cada teste coleta erros e termina `expect(errors).toEqual([])`.
1. Clicar num título rola até a seção sem mover o cursor: montar doc com `# Começo`, 30 parágrafos de enchimento (ex.: `Linha longa de enchimento número N.` separados por linha em branco), `## Alvo`, mais 10 parágrafos, `### Fim do índice`; inserir com `replaceDoc`, focar `.cm-content`, `Control+End` (cursor no fim), abrir o painel. Registrar `scrollTop` inicial de `.cm-scroller` (deve ser > 0 no fim); clicar via `page.locator("#outline").getByRole("button", {name: "Alvo"})` (ou clique no item de "Começo" com scroll inicial alto): rolar até "Começo" primeiro caso o scroll inicial não baste; forma determinística: clicar em "Começo" → `.cm-scroller.scrollTop` fica ~0; depois clicar em "Alvo" → `expect.poll(() => scroller.scrollTop)` > 0; a linha renderizada do título "Alvo" (`.cm-line.cm-heading` com texto `"Alvo"`, sem `## `) tem `boundingBox().y` dentro de ~140px do topo da `.cm-scroller`; o painel continua visível (`#outline` com `.open`); o elemento ativo está dentro do editor (`.cm-content` contém `document.activeElement` ou `activeElement.closest(".cm-editor")` não nulo); o título "Alvo" continua renderizado sem `#`/`##` (cursor não foi para lá). Sem clicar em mais nada, `page.keyboard.insertText("Z")` e Ctrl+A/Ctrl+C → fonte igual ao documento original + `"Z"` no final (cursor antigo preservado) e o doc não contém `# Alvo` renderizado de volta (título ainda renderizado antes de selecionar tudo).
2. Clicar em título aninhado (H3 dentro de H2) rola até ele e mantém cópia exata: doc longo com `# Topo`, parágrafos, `## Meio`, parágrafos, `### Fundo` e parágrafos finais; inserir com `replaceDoc`, focar `.cm-content`, `Control+End` (cursor no último parágrafo, longe de `Fundo`), abrir índice e clicar em `Fundo` → `.cm-scroller` tem `scrollTop` > 0; a linha do título "Fundo" renderizada sem `###` fica no topo visível (boundingBox perto do topo do scroller); Ctrl+A/Ctrl+C devolve o markdown original exato (nada mudou); painel aberto; depois `Escape` fecha o painel.
3. Regressão mínima de rolagem: com o editor em viewport, `.cm-scroller` tem `scrollHeight > clientHeight` para o doc longo e a janela não rola (`window.scrollY === 0`); documentos curtos continuam com o editor preenchendo a janela (`clientHeight >= window.innerHeight - 2`).
4. Clicar em item com `data-pos` inválido (doc com `# Um` e alguns parágrafos, cursor em `Control+End`; abrir índice, alterar via `page.evaluate` `dataset.pos = "999999"` num item, clicar) não lança erro, não muda a seleção/cópia e não fecha o painel; o conteúdo copiado continua idêntico ao original.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/outline.spec.js --reporter=line`
Expected: FAIL nos novos testes de navegação (clique não rola).

- [ ] **Step 3: Implementar viewport e navegação**

- CSS: ajustar `html, body`/`.cm-editor`/`.cm-content` conforme Global Constraints sem alterar tipografia/cores; conferir que `#outline`, `#outline-toggle`, `#status` e `#copy` seguem fixos.
- JS: adicionar o listener delegado de clique em `#outline` conforme Interfaces; usar `EditorView.scrollIntoView` já importado (`EditorView`); não tocar `view.dispatch({selection})`.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test --reporter=line`
Expected: PASS (65 atuais + 11 Task 1 + 4 Task 2 = 80).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/outline.spec.js
git commit -m "feat: jump to heading sections from outline without moving cursor"
```
