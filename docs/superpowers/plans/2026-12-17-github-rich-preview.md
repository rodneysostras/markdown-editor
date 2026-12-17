# Preview rico GitHub (Alertas + Mermaid) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Renderizar ao vivo alertas GitHub (`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`) com visual GitHub e diagramas ` ```mermaid ` via Mermaid carregado sob demanda, mantendo markdown como fonte, cópia exata e todo o comportamento existente.

**Architecture:** Um único `index.html`. Alertas são detectados na árvore Lezer (Blockquote de topo com linha marcadora e conteúdo), recebem classes de linha + cores e um widget inline de título (ícone + label) via as decorações existentes. Mermaid estende o `CodeBlockWidget`/fábrica de blocos: `mermaid` vira `div.cm-mermaid-block` com loading, import dinâmico de `mermaid@13.0.0` (jsDelivr), inicialização strict/tema, SVG via DOMParser, fallback para bloco de código e refresh por `matchMedia` + StateEffect/epoch.

**Tech Stack:** HTML/CSS/JS inline em `index.html`; CodeMirror 6 já fixado via esm.sh; import dinâmico somente de `https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs`; testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-17-github-rich-preview-design.md`

## Global Constraints

- App único `index.html` (CSS inline `<style>`, um `<script type="module">` inline); sem build/bundler; nenhuma dependência/import novo além do import dinâmico do Mermaid CDN acima (não importar Mermaid estaticamente). DOM do app via `createElement`/`textContent`/`createElementNS`; **nunca** `innerHTML` com conteúdo do usuário (SVG do Mermaid: `DOMParser` + validação + `importNode`).
- Markdown é a fonte: alertas/Mermaid nunca alteram o texto; cópia exata (`view.state.doc.toString()`); preview, índice, tarefas (drawer), drop/autosave, Ctrl+S, contador, redimensionamento, foco (`editorFocused`) e Escape atuais não podem regredir. **134 testes existentes** (inclui `tests/doc-count.spec.js` 5) devem continuar passando sem modificação/ enfraquecimento.
- **Alertas — detecção (`findAlerts(state)`):** percorrer a árvore (`getTree(state)`); considerar `Blockquote` com `parent?.name === "Document"` (fora de blockquote/listas). Linha inicial = `firstLine = doc.lineAt(node.from)`; regex `^ {0,3}>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$` case-insensitive (exige um único `>`). Exigir conteúdo após o marcador: existir pelo menos uma linha entre `firstLine.number + 1` e `doc.lineAt(Math.max(node.from, node.to - 1)).number` cujo texto após remover `/^ {0,3}>[ \t]?/` tenha `.trim() !== ""`. Retornar `{type, label, firstLineFrom, firstLineTo, lastLineFrom, markerFrom, markerTo, blockFrom, blockTo}`. `type` maiúsculo; label PT: NOTE→`Nota`, TIP→`Dica`, IMPORTANT→`Importante`, WARNING→`Aviso`, CAUTION→`Cuidado`; classe `cm-alert-${type.toLowerCase()}`. `markerFrom/markerTo` = range do `[!TIPO]` (absoluto; ex.: `line.from + line.text.toLowerCase().indexOf("[!")` até `+ markerLength`).
- **Alertas — decoração:** no `buildDecorations`: pré-scan `alerts = findAlerts(state)` antes do walk; mapas `alertByBlockFrom` (para o handler `decorateBlockquote`) e `alertLines` (`line.from -> {type, header, end, depth}`). Para todo Blockquote-alerta, todas as linhas do range recebem **uma única decoração de linha** combinando `cm-blockquote cm-blockquote-${depth} cm-alert cm-alert-${type}` (+ `cm-alert-header` na primeira, `cm-alert-end` na última) — depth = profundidade atual do blockquote (1 no alerta topo). Linhas de blockquote normais continuam como hoje (`cm-blockquote cm-blockquote-N`). Na linha do cabeçalho, quando `!touches(firstLineFrom, firstLineTo)` e `!intersectsHidden(...)`: substituir o range do marcador por `AlertTitleWidget(type)` inline; quando tocada (`touches`), NÃO substituir o marcador e NÃO esconder a `QuoteMark` do cabeçalho (fonte crua `> [!NOTE]` visível) — `decorateQuoteMark` deve checar se a linha é cabeçalho de alerta e está tocada; outras QuoteMarks (linhas de conteúdo) seguem regra normal. Com `focused=false` (editor sem foco), `touches=false` → tudo renderiza incluindo título.
  - `AlertTitleWidget extends WidgetType` (`type`, `label`): `eq` compara type/label; `ignoreEvent()` retorna `false`; `toDOM()` = `<span class="cm-alert-title cm-alert-title-${typeLower}">` contendo `<svg class="cm-alert-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">` (ícone estático próprio por tipo via `createElementNS`, preenchido com `currentColor`) + nó de texto com label. Sem `innerHTML`.
  - Ignorar nós de link no marcador: em `decorateLink` (e qualquer handler de link que trate `[!NOTE]`) retornar `false` sem decorar quando o range do nó estiver contido no range de algum `marker` de alerta (Lezer lê `[!NOTE]` como `Link`).
- **Alertas — CSS:** `:root` vars `--alert-note: #0969da; --alert-tip: #1a7f37; --alert-important: #8250df; --alert-warning: #9a6700; --alert-caution: #cf222e;`; em `@media (prefers-color-scheme: dark)`: `--alert-note: #4493f8; --alert-tip: #3fb950; --alert-important: #ab7df8; --alert-warning: #d29922; --alert-caution: #f85149;`. `.cm-line.cm-blockquote.cm-alert { border-left-width: 4px; border-left-color: var(--alert-color); color: var(--fg); padding-left: 14px; }`; `.cm-line.cm-alert.cm-alert-note { --alert-color: var(--alert-note); }` (idem tip/important/warning/caution); `.cm-line.cm-alert-header { padding-top: 4px; }`; `.cm-line.cm-alert-end { padding-bottom: 6px; }`; `.cm-alert-title { display:inline-flex; align-items:center; gap:6px; font-weight:600; line-height:1.5; color: var(--alert-color); }`; `.cm-alert-icon { flex:none; display:inline-block; fill: currentColor; vertical-align: middle; }`.
- **Mermaid — constante/loader:** `const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs";` `loadMermaid()` retorna promessa cacheada de `import(MERMAID_URL).then(m => m.default ?? m)`; em erro limpa o cache e rejeita. `mermaidTheme()` = `window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default"`; `ensureMermaid(theme)` após carregar chama `mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme })` quando `theme !== lastMermaidTheme` (seta last). `let mermaidEpoch = 0; let mermaidSeq = 0;`.
- **Mermaid — widget/bloco:** no `CodeBlockWidget` (estender construtor `(info, code, epoch = 0)` e `eq` compara info/code/epoch), quando `info.trim().toLowerCase() === "mermaid"`, `toDOM(view)` retorna `div.cm-mermaid-block` com `<span class="cm-mermaid-loading">Mermaid…</span>`, listener de `click` no root (igual ao código atual: `view.posAtDOM(root)` → dispatch `selection.anchor = pos + 1`, `scrollIntoView: true`, `view.focus()`), `ignoreEvent()` true. Iniciar render assíncrono (sem await no toDOM): `ensureMermaid(mermaidTheme())` → `const id = "cm-mermaid-" + (++mermaidSeq); const res = await mermaid.render(id, code)` → `svg = typeof res === "string" ? res : res.svg` → validar/importar via DOMParser:
  ```
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  const svgEl = parsed.documentElement;
  if (!svgEl || svgEl.nodeName.toLowerCase() !== "svg" || parsed.querySelector("parsererror")) throw new Error("invalid svg");
  ```
  Antes de aplicar: se `!wrap.isConnected || epoch !== mermaidEpoch` → ignorar (descartar). Aplicar `wrap.replaceChildren(document.importNode(svgEl, true))`. Em qualquer falha (import/render/svg inválido): se ainda conectado e época atual, `wrap.classList.add("cm-mermaid-fallback")`, `wrap.replaceChildren(buildCodeBlock(info, code))` (helper que cria `<pre class="cm-code-block">` com `<span class="cm-code-lang">` info e `<code>` textContent code — reutilizado pelo caminho não-mermaid; sem listener próprio no pre). Não logar `console.error`, não deixar promessa rejeitar sem catch. Blocks não-mermaid continuam exatamente `pre.cm-code-block code` com clique como hoje.
  - Cache de blocos/hidden: `collectHiddenBlocks` passa `mermaidEpoch` ao criar `CodeBlockWidget` (para mermaid; 0 para outros) para `eq` recriar após troca de tema.
  - **Tema ao vivo:** `const refreshPreview = StateEffect.define();` `livePreview.update` recalcula também quando `tr.effects.some(e => e.is(refreshPreview))`; `const darkQuery = window.matchMedia("(prefers-color-scheme: dark)"); darkQuery.addEventListener("change", () => { mermaidEpoch++; view.dispatch({ effects: refreshPreview.of(null) }); });` (após view criada; sem loop). O widget usa `mermaidEpoch` no construtor/epoch.
  - **CSS Mermaid:** `.cm-mermaid-block { background: var(--code-bg); border-radius: 8px; padding: 12px 14px; margin: 8px 0; overflow-x: auto; cursor: pointer; }`; `.cm-mermaid-block svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }`; `.cm-mermaid-loading { font-family: var(--mono); font-size: .85em; color: var(--muted); }`; `.cm-mermaid-block.cm-mermaid-fallback { background: transparent; padding: 0; cursor: default; }` (clique ainda revela pelo listener do root).
- **Testes:** `@playwright/test` Edge, sem download de browser; `file://`; todo teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`; saída pristine. `tests/alerts.spec.js` (5 novos) e `tests/mermaid.spec.js` (8 novos). Stubs de Mermaid nos testes via `page.route("**/mermaid@13.0.0/dist/mermaid.esm.min.mjs", ...)` antes de abrir a página, servindo módulo ESM com `window.__mermaid = {init:[], calls:[]}` e `export default { initialize(cfg){...}, async render(id, code){...} }` retornando `<svg xmlns="http://www.w3.org/2000/svg" data-id="..."><text>...</text></svg>` (escape XML) e lançando erro para códigos contendo `"FAIL"`; um teste smoke real sem stub usa a CDN. Não commitar `.superpowers/`.

## Review Focus

1. **Alertas — visual e conteúdo:** os 5 tipos renderizam título PT/ícone/cor de borda corretos, `>`/marcador escondidos, texto e markdown interno (negrito, código inline, checkbox) funcionando, cópia exata; fundo/texto no tema claro/escuro via vars. Cobertura: Task 1 testes 1 e 3.
2. **Alertas — detecção e unidade ativa:** somente topo, `>[!NOTE]`/espaços/case-insensitive com conteúdo; negativos (sem conteúdo, `[!FOO]`, texto na mesma linha, `>> [!NOTE]`, dentro de lista) ficam blockquote normal sem `.cm-alert`; cursor na linha do cabeçalho revela `> [!NOTE]` cru sem estilo de link, demais linhas renderizam; sair/blur volta o título; clicar no título posiciona cursor e revela. Cobertura: Task 1 testes 2, 4 e 5.
3. **Mermaid — carregamento/segurança/fallback:** import só quando há diagrama; `initialize` com `{startOnLoad:false, securityLevel:"strict", suppressErrorRendering:true, theme}`; SVG só é inserido após DOMParser válido/importNode; diagrama inválido ou módulo que falha cai em `pre.cm-code-block` com `.cm-code-lang mermaid` e código literal, sem erros no console/página; `mermaid` não vira bloco de código comum, `js`/sem info não são afetados. Cobertura: Task 2 testes 1, 3, 4.
4. **Mermaid — interação/foco/tema/múltiplos:** clique no diagrama revela cercas e fonte, cópia exata, sair re-renderiza; cursor dentro do bloco mostra fonte crua e blur/desfoque renderiza diagrama; tema dark no load + troca ao vivo re-renderiza com época nova sem duplicar SVG; múltiplos diagramas renderizam independentes e edição/substituição re-renderiza (resultado antigo lento não sobrescreve o novo). Cobertura: Task 2 testes 2, 5, 6, 7.
5. **Smoke real e regressão:** com a CDN real (`mermaid@13.0.0`), flowchart simples renderiza SVG com os rótulos, clicar revela markdown e cópia exata; todos os 134 testes anteriores passam sem alteração. Cobertura: Task 2 teste 8 + suíte completa.

---

### Task 1: Alertas GitHub no preview

**Files:**
- Modify: `index.html`
- Create: `tests/alerts.spec.js`

**Interfaces:**
- Consumes: `getTree`, `buildDecorations`, `collectHiddenBlocks`, `decorateBlockquote`/`decorateQuoteMark`, `handlers`/walker, `livePreview`, `touches`/`intersectsHidden`, `hide`/`mark`, `Decoration.line`, existing `renderInline`-style DOM creation patterns e `tests/helpers.js` (`openEditor`, `replaceDoc`, `readClipboard`, `installDropStub`, `dropFile`).
- Produces (em `index.html`):
  - CSS vars `--alert-note/tip/important/warning/caution` (claro/escuro) e regras `.cm-alert*`, `.cm-alert-title`, `.cm-alert-icon` conforme Global Constraints.
  - `function findAlerts(state): Array<AlertInfo>` (com regra de detecção exata).
  - `class AlertTitleWidget extends WidgetType` (helper de SVG estático por tipo via `createElementNS`).
  - Em `buildDecorations`: mapas/alert lines combinados na decoração de linha; substituição do marcador pelo `AlertTitleWidget` quando não tocado; supressão de decoração de link para ranges de marcador; QuoteMark do cabeçalho não escondida quando linha tocada.
- Produces (testes `tests/alerts.spec.js`, cada um com `collectErrors` e `expect(errors).toEqual([])`):
  - `collectErrors(page)` local (pageerror + console error). Helper para copiar via botão `#copy` (`copyViaButton`) e `statusDe` não necessário.

- [ ] **Step 1: Escrever os 5 testes falhando em `tests/alerts.spec.js`**

1. **5 tipos renderizam:** doc com os cinco alertas, cada um com um parágrafo (`> [!NOTE]\n> nota\n\n> [!TIP]\n> dica\n\n> [!IMPORTANT]\n> importante\n\n> [!WARNING]\n> aviso\n\n> [!CAUTION]\n> cuidado\n\nfim`). Focar `.cm-content`, `Control+End`. Verificar: 5 linhas de cabeçalho com `.cm-line.cm-alert.cm-alert-header` e classes `cm-alert-note/tip/important/warning/caution`; cada cabeçalho contém `.cm-alert-title` com texto `Nota`/`Dica`/`Importante`/`Aviso`/`Cuidado` e um `svg.cm-alert-icon`; nenhuma `.cm-line` renderizada contém `[!NOTE]`, `[!TIPO]` ou `>` inicial; linhas de conteúdo têm `.cm-alert` correspondente; cor da borda esquerda computada diferente por tipo e igual a `var(--alert-<tipo>)` resolvida (`getComputedStyle` em uma linha e no `:root`); cópia via `#copy` igual ao doc original exato. (Opcional: títulos coloridos --alert-color.)
2. **Detecção/limites:** doc com positivos e negativos (cursor em `fim`): `> [!note]\n> minúsculo` (alerta note), `>[!WARNING]\n> sem espaço` (warning), `   > [!TIP]  \n> recuo` (tip), `> [!CAUTION]\n>\n> linha vazia` (caution), e negativos `> [!NOTE]\n>` (sem conteúdo), `> [!NOTE] mesmo texto\n> x`, `> [!FOO]\n> x`, `>> [!NOTE]\n>> dentro`, `- > [!NOTE]\n  > lista`, e blockquote normal `> citação`. Verificar quantidade de `.cm-alert` apenas nas linhas dos 4 positivos (nenhuma linha `.cm-alert` para negativos; `[!FOO]`/`[!NOTE] mesmo texto` continuam visíveis como texto), títulos corretos ("Nota", "Aviso", "Dica", "Cuidado"); cópia exata.
3. **Markdown interno no alerta:** doc `> [!IMPORTANT]\n> **forte** e \`código\`\n>\n> - [ ] tarefa` + `fim`; cursor em `fim` (focado). Verificar título "Importante"; `.cm-strong` com texto forte; `.cm-inline-code`; `input.cm-task-checkbox` presente na linha da tarefa (desmarcado); `[!IMPORTANT]`/`>` não visíveis; cópia exata do doc; alternar checkbox pelo clique mantém alerta renderizado e cópia reflete `[x]`.
4. **Unidade ativa/blur:** doc do teste 1 simples `> [!NOTE]\n> conteúdo\n\nfim`; abrir editor; focar `.cm-content`, `Control+End` → título "Nota" visível. `Control+Home` (cursor no cabeçalho) → `.cm-alert-title` some, primeira `.cm-line` mostra `> [!NOTE]` literal (contém `>` e `[!NOTE]`), sem `.cm-link` nessa linha, linha mantém `.cm-alert.cm-alert-note.cm-alert-header`; `.cm-line` de conteúdo continua renderizada (sem `>`). Mover cursor para `fim` (`Control+End`) → título "Nota" volta. De novo `Control+Home` para fonte crua e então clicar no botão "Índice" (tira foco do conteúdo, preview limpo) → título "Nota" reaparece mesmo com a seleção no cabeçalho; fechar índice; focar `.cm-content` (`Control+Home`) → fonte crua de novo (regra de foco). Sem erros.
5. **Clique no título/linha:** doc `> [!NOTE]\n> texto\n\nfim`; focado em `fim` (título renderizado). Clicar em `.cm-alert-title` (ou na linha do cabeçalho) → cursor vai para o cabeçalho e a fonte `> [!NOTE]` aparece (widget some); clicar em `fim` (ou `Control+End`) → título volta; cópia do doc exata sempre. Sem erros.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/alerts.spec.js --reporter=line`
Expected: FAIL (alertas ainda são blockquotes normais; `[!NOTE]` aparece/renderiza como link e sem títulos/cores).

- [ ] **Step 3: Implementar em `index.html`**

- CSS vars/tema + regras de alerta e título/ícone conforme Global Constraints (cuidar para `.cm-line.cm-blockquote.cm-alert` vencer `.cm-line.cm-blockquote` e `.cm-blockquote-N` em borda/padding/cor; não alterar estilos de blockquote normal).
- JS: `findAlerts` (usar `getTree(state)`; varredura; checagem de conteúdo; regex case-insensitive; retorna dados com `blockFrom = node.from` e `firstLineFrom = doc.lineAt(node.from).from` — podem diferir com recuo inicial ≤3 espaços), `AlertTitleWidget` (SVG por tipo com paths estáticos 16×16, `createElementNS`, `textContent` do label; `ignoreEvent` false), integração no `buildDecorations` (mapa de alertas indexado por `node.from` (`blockFrom`), não por `firstLineFrom`; line decoration única com classes; substituição do marcador por widget quando `!touches(firstLineFrom, firstLineTo)` e sem hidden; pular decoração de link no range do marcador; `decorateQuoteMark` sem esconder a QuoteMark do cabeçalho quando a linha do cabeçalho está tocada). Alertas dentro de blockquote/list não entram.
- Não mexer em Mermaid, layout ou comportamento de foco/cópia; sem `innerHTML`.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/alerts.spec.js tests/block.spec.js tests/inline.spec.js tests/tasks.spec.js --reporter=line`
Expected: PASS (5 novos + subconjunto existente).
Run: `npx playwright test --reporter=line` (pode demorar ~3 min)
Expected: PASS 139 (134 existentes + 5 novos), saída pristine; nenhum teste existente modificado.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/alerts.spec.js
git commit -m "feat: render GitHub alerts live with type colors, icons and labels"
```

---

### Task 2: Mermaid no preview (carregamento lazy, tema, fallback)

**Files:**
- Modify: `index.html`
- Create: `tests/mermaid.spec.js`

**Interfaces:**
- Consumes: `collectHiddenBlocks` (criação de `CodeBlockWidget`), `CodeBlockWidget`, `livePreview` StateField/`EditorView.updateListener`, `StateEffect` já importado, `refreshPreview` novo, `tests/helpers.js`.
- Produces (em `index.html`):
  - `const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs";`
  - `let mermaidEpoch = 0; let mermaidSeq = 0; let mermaidPromise = null; let lastMermaidTheme = null;`
  - `function loadMermaid(): Promise<any>` (cache; `import(MERMAID_URL)`; `mod.default ?? mod`; reset do cache em rejeição).
  - `async function ensureMermaid(theme: string)` (inicializa quando tema difere; `initialize` com opções exatas).
  - `function buildCodeBlock(info: string, code: string): HTMLPreElement` (helper `<pre class="cm-code-block">` com lang opcional e `<code>` textContent; reutilizado pelo não-mermaid e pelo fallback).
  - `async function renderMermaidInto(wrap: HTMLElement, code: string, epoch: number): Promise<void>` (ensure/theme; id único; render; DOMParser validação; guarda `wrap.isConnected && epoch === mermaidEpoch`; sucesso → `wrap.replaceChildren(importNode(svg))`; falha → `.cm-mermaid-fallback` + `replaceChildren(buildCodeBlock(info, code))`; nunca lança/loga erro).
  - `class CodeBlockWidget` atualizado: construtor `(info, code, epoch = 0)`, `eq` compara info+code+epoch; para mermaid retorna wrapper `.cm-mermaid-block` com loading + clique reveal + dispara render; para não-mermaid retorna `buildCodeBlock` com listener de clique no pre como hoje. `collectHiddenBlocks` passa `mermaidEpoch` para mermaid (e 0/omitido para outros) — ou passa sempre e o wrapper decide; garantir `eq` só considera epoch para mermaid.
  - `const refreshPreview = StateEffect.define();` `livePreview.update` também rebuilda em `refreshPreview`; listener `matchMedia("(prefers-color-scheme: dark)")` `change` (adicionar após `view` criada) incrementa `mermaidEpoch` e despacha `refreshPreview`; sem timer/loop.
  - CSS Mermaid/loading/fallback/ícone/SVG conforme Global Constraints.
  - Testes `tests/mermaid.spec.js` com 8 testes abaixo.

- [ ] **Step 1: Escrever os 8 testes falhando em `tests/mermaid.spec.js`**

Helpers locais: `collectErrors`; `MERMAID_URL_PATTERN = "**/mermaid@13.0.0/dist/mermaid.esm.min.mjs"`; `stubModule` (string JS: `window.__mermaid={init:[],calls:[]}; let theme=null; export default { initialize(cfg){ window.__mermaid.init.push(cfg); theme=cfg.theme; }, async render(id, code){ window.__mermaid.calls.push({id, code, theme}); if(code.includes("SLOW")) await new Promise(r=>setTimeout(r,600)); if(code.includes("FAIL")) throw new Error("bad diagram"); const esc=code.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); return `<svg xmlns="http://www.w3.org/2000/svg" data-mermaid-id="${id}"><text>${esc}</text></svg>`; } };`); `stubMermaid(page)` = `page.route(MERMAID_URL_PATTERN, route => route.fulfill({status:200, contentType:"text/javascript", body: stubModule}))`; `openWithDoc(page, text)` = `openEditor`, `replaceDoc`; helper `focusEnd(page)` = clicar `.cm-content`, `Control+End`; helper `mermaidBlocks = page.locator(".cm-mermaid-block")`; sentinel `fim` no fim para manter cursor fora do bloco. Cada teste coleta erros e termina `errors == []`.
1. **Render básico via stub, init/segurança e isolamento:** `stubMermaid(page)` antes de abrir; viewport 1000x800; doc ```mermaid\ngraph TD\n  A-->B\n```\n\n```js\nconst x = 1;\n```\n\nfim; `openEditor`, `replaceDoc`, focar `.cm-content`, `Control+End`. `expect.poll` `page.locator(".cm-mermaid-block svg").count()` é 1; o svg tem `<text>` contendo `graph TD`/`A-->B`; `.cm-mermaid-block pre.cm-code-block` count 0; `pre.cm-code-block` existe para o bloco js (e não dentro de `.cm-mermaid-block`); `window.__mermaid.calls` tem 1 chamada com `code === "graph TD\n  A-->B"`? (verificar conteúdo exato do texto do bloco; se o parser incluir newline final, usar `toContain("A-->B")`); `window.__mermaid.init[0]` casa `{startOnLoad:false, securityLevel:"strict", suppressErrorRendering:true, theme:"default"}` (comparar propriedades); cópia via `#copy` igual ao doc original exato.
2. **Clique revela fonte, sair re-renderiza, cópia exata:** mesmo doc só com mermaid + `fim`; renderizado; clicar em `.cm-mermaid-block` → widget some, `.cm-line` mostra as linhas com ` ```mermaid ` e `graph TD`; `document.activeElement` dentro de `.cm-editor`; Ctrl+A/Ctrl+C devolve o doc original; pressionar `Control+End` (cursor em `fim`) e/ou clicar em `fim` → poll svg volta a existir; `calls` aumenta; cópia pelo botão `#copy` exata.
3. **Sintaxe inválida → fallback literal:** doc ```mermaid\nFAIL diagrama\n```\n\nfim; stub rejeita para `FAIL`; `Control+End`; poll `.cm-mermaid-block.cm-mermaid-fallback` visível; contém `pre.cm-code-block` com `.cm-code-lang` texto `mermaid` e `code` com `FAIL diagrama`; nenhum `svg` em `.cm-mermaid-block`; clique no fallback revela as linhas com cercas (widget some); copiar Ctrl+A/Ctrl+C exato; sem erros.
4. **Falha de import → fallback:** rota para o módulo responde JS que lança na avaliação (`throw new Error("offline");`); doc mermaid + `fim`; poll `.cm-mermaid-block.cm-mermaid-fallback pre.cm-code-block code` com o código; nenhum svg; depois remover a rota (`page.unroute(MERMAID_URL_PATTERN)`) e/ou editar? (o cache de import rejeitado é limpo; testar retry seria editar o bloco e voltar: opcional) — ao menos fallback literal e `errors == []` (garantir que nenhum erro de console/página escape; se o Chromium registrar erro de console para módulo que lança, reportar e ajustar rota para módulo que carrega mas rejeita `render`; nesse caso usar `export default { initialize(){}, render(){ return Promise.reject(new Error("offline")); } }` como falha de render — distinguir do teste 3 que é rejeição por conteúdo). Sem erros.
5. **Tema inicial dark e troca ao vivo:** `page.emulateMedia({ colorScheme: "dark" })`; stub; doc mermaid + `fim`; `Control+End`; poll svg; `init[0].theme === "dark"` e `calls[0].theme === "dark"`; `page.emulateMedia({ colorScheme: "light" })`; poll `window.__mermaid.init` conter `"default"` e nova chamada de render com `theme:"default"`; `.cm-mermaid-block svg` continua count 1; sem erros.
6. **Foco/ativo e blur:** stub; doc mermaid + `fim`; focar `.cm-content`, `Control+End` → svg visível. `Control+Home` (cursor dentro do bloco cercado) → `.cm-mermaid-block` some, `.cm-line` contém ` ```mermaid `; clicar no botão "Índice" (blur do conteúdo) → poll `.cm-mermaid-block svg` volta a existir mesmo com seleção no bloco (preview limpo); fechar índice, clicar `.cm-content`, `Control+Home` → fonte crua de novo; `Control+End` → svg; sem erros.
7. **Múltiplos diagramas, edição e resultado obsoleto:** stub com atraso para `SLOW`; doc com dois blocos mermaid (`graph TD\n A-->B` e `graph LR\n X-->Y`) + `fim`; `Control+End`; poll 2 `.cm-mermaid-block svg` (textos contêm A-->B e X-->Y). Substituir o doc por um com bloco `SLOW_OLD` (dispara render lento) + `fim` e cursor `Control+End`; antes do atraso terminar, substituir de novo por bloco `graph TD\n NOVO` + `fim` e cursor `Control+End`; aguardar ~800ms + poll: existe exatamente 1 `.cm-mermaid-block svg`, seu texto contém `NOVO` e não `SLOW_OLD`; `calls` contém ambas as chamadas (SLOW_OLD e NOVO) mas o DOM final mostra NOVO; cópia exata do doc final; sem erros.
8. **Smoke real Mermaid CDN:** SEM stub; viewport 1000x800; doc ```mermaid\ngraph TD\n  A[Inicio] --> B[Fim]\n```\n\nfim; `Control+End`; `expect.poll(() => page.locator(".cm-mermaid-block svg").count(), {timeout: 30000}).toBe(1)`; o svg tem texto contendo `Inicio` e `Fim` (ou ao menos 1 `<text>` não vazio/`svg` com tamanho > 0; usar `toContain` nos textos dos `<text>`); clicar em `.cm-mermaid-block` revela ` ```mermaid `; copiar Ctrl+A/Ctrl+C exato; sem erros de página/console. (Timeout total do teste ~45s; import real do Mermaid v13 validado na pesquisa.)

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/mermaid.spec.js --reporter=line`
Expected: FAIL (blocos mermaid hoje são `pre.cm-code-block` comuns; sem `.cm-mermaid-block`/SVG).

- [ ] **Step 3: Implementar em `index.html`**

- CSS/tema Mermaid/fallback/loading/SVG conforme Global Constraints. JS: constantes, loader cacheado (limpa em erro), `ensureMermaid`, tema/`matchMedia` listener + `mermaidEpoch`/`refreshPreview`, `buildCodeBlock`, `renderMermaidInto`, `CodeBlockWidget` estendido e `collectHiddenBlocks` passando epoch para mermaid. Inserir `StateEffect` refresh no update do `livePreview`; registrar listener de mídia após `view` criada (e manter referência; sem loops). Cuidar da ordem: `CodeBlockWidget`/`state`/`livePreview` definidos antes de `collectHiddenBlocks` usá-los; `refreshPreview` disponível ao `livePreview`; `mermaidEpoch` mutável declarado antes do uso em `buildDecorations`/`collectHiddenBlocks`. Nada de `console.error`; catch completo de import/render/DOMParser; remover placeholder e aplicar SVG só se conectado e época atual; falha após retry? uma tentativa por widget/epoch (não loopar). Não mudar `info` exibida no fallback (mostrar `mermaid`) nem o texto `code`.
- Não usar `innerHTML`; para criar SVG do app (alert já feito Task 1) não conflitar. Renderização Mermaid em light/dark deve funcionar; `initialize` só quando tema muda (evitar repetir em cada render do mesmo tema).

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/mermaid.spec.js tests/block.spec.js tests/file-drop.spec.js tests/outline.spec.js --reporter=line`
Expected: PASS (8 novos + subconjunto existente).
Run: `npx playwright test --reporter=line` (pode demorar ~3–4 min; rede CDN necessária)
Expected: PASS 147 (134 existentes + 5 alertas + 8 mermaid), saída pristine; nenhum teste existente modificado.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/mermaid.spec.js
git commit -m "feat: render Mermaid diagrams live with lazy CDN loading, theme and fallback"
```
