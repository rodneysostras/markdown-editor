# Refinamento do índice lateral (ícone externo, grid, foco, títulos longos) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir quatro pontos do índice lateral: ícone de abrir fora do sidebar, grid em que o conteúdo fica centralizado na janela quando há espaço e o sidebar só sobrepõe em tela pequena, live preview limpo quando o foco sai do conteúdo, e títulos longos quebrando/rolando dentro do sidebar.

**Architecture:** Continua um único `index.html`. Layout resolvido com CSS (`@media` em três faixas: larga ≥1340px, média 769–1339px, pequena ≤768px; sidebar 260px; coluna 820px) e o ícone fixo deslocado conforme o estado aberto/faixa. O live preview (StateField de decorações) passa a considerar o foco do editor (foco/blur do conteúdo via CodeMirror) além da seleção: sem foco, nenhuma unidade ativa revela fonte. Títulos longos no sidebar quebram em várias linhas com rolagem vertical própria.

**Tech Stack:** HTML/CSS/JS inline em `index.html`; CodeMirror 6 já fixado via esm.sh (nenhum novo import/dependência); testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-16-outline-refinement-design.md`

## Global Constraints

- App único `index.html` (CSS inline `<style>`, JS inline um `<script type="module">`); sem build/bundler; sem novas dependências/imports; imports só esm.sh com versões já fixadas (`state@6.7.6`, `view@6.44.3`, `commands@6.11.2`, `language@6.13.1`, `lang-markdown@6.5.3`).
- Markdown é a fonte; nenhum comportamento de cópia/preview/drop/autosave pode regredir além do explicitado (foco). DOM do índice via `createElement`/`textContent` (nunca `innerHTML` com conteúdo do documento).
- Sidebar `S = 260px`, coluna `C = 820px`; quebras: larga `>= 1340px`, média `769px..1339px`, pequena `<= 768px`. Em todas: sem rolagem horizontal da página; `#outline` fixo à esquerda, altura da janela, 260px (pequena: `min(260px, 100vw - 48px)`), z-index 20; `.cm-content { max-width: 820px; margin: 0 auto }` preservado.
- **Ícone `#outline-toggle` sempre fora da caixa do sidebar:** fechado `left: 12px; top: 12px`; aberto em larga/média `left: 272px` (`S + 12`); aberto em pequena `left: calc(min(260px, 100vw - 48px) + 12px)`; `transition: left 0.18s ease`; `z-index: 30`. `#outline` sem padding reservado ao ícone (`padding: 12px 10px 16px`). `#status` sempre fora do sidebar e visível: fechado `left: 52px`; aberto em larga/média `left: 312px` (ou equivalente ≥ direita do sidebar + folga, sem sobrepor editor em 1000px: trocar para `left: 312px` e aceitar; verificar em teste que não sobrepõe sidebar); em pequena aberto `left: 312px` é aceitável mesmo sobre o editor (drawer), não sobre o sidebar. `#status` pode ficar oculto apenas se vazio. O status deve permanecer legível (sem clipping) na largura de teste 1000px em larga/média.
- **Faixas de layout com `body.outline-open`:**
  - larga (`>= 1340px`): `#editor { margin-left: 0 }`; sidebar aberto ocupa a calha esquerda (x 0..260) SEM deslocar o conteúdo — centro da coluna = centro da janela; em 1440px coluna em x=310..1130, centro 720. Fechado: coluna centralizada na janela.
  - média (`769..1339px`): `#editor { margin-left: 260px }` quando aberto; coluna centralizada na área restante `janela - 260`; fechado `margin-left: 0` (coluna centralizada na janela).
  - pequena (`<= 768px`): sidebar aberto é drawer sobreposto ao conteúdo; `#editor { margin-left: 0 }`; largura do sidebar `min(260px, 100vw - 48px)`; fundo opaco do tema; sem empurrar/encolher a coluna. Fechado: layout normal.
  - Transições de `margin-left`, `transform`, `left` ~0.18s; o layout deve convergir sem JS de resize (redimensionar com sidebar aberto/fechado aplica a faixa nova).
- **Foco e live preview:** com o editor focado (`document.activeElement`/estado de foco do CodeMirror no `contentDOM`), regra atual: unidade ativa revela fonte e estilos; **sem foco no conteúdo** (clicou no ícone, item do índice, sidebar, botão copiar, diálogo, qualquer outro lugar), nenhuma unidade revela fonte: o documento inteiro renderiza limpo, sem `#`, `**`, crases, cercas ou pipes, mantendo estilos (negrito, heading, código, bloco de código, tabela etc.). O recálculo deve ocorrer ao ganhar/perder foco sem mudar o documento nem a seleção (ex.: o StateField de decorações recebe um efeito/facet de foco, ou ouve `focus`/`blur` do DOM e redesenha; `view.hasFocus`/`ViewUpdate.focusChanged` devem refletir o estado já no momento do rebuild). Ao refocar o conteúdo, a unidade ativa revela a fonte como hoje.
- **Consequências de foco/heurística de atividade:** `buildDecorations(state, focused)` ou equivalente — quando `focused === false`, a checagem de seleção que decide revelar fonte/widget é desligada (todo nó renderiza; nenhum nó revela); quando `focused === true`, `selectionTouches` funciona como hoje. O clique num item do índice **não** devolve foco ao editor: apenas rola (`EditorView.scrollIntoView(line.from, {y: "start"})`), mantém o foco no item do sidebar, painel aberto, seleção/cursor preservados; o texto todo continua renderizado limpo (não mostra `#` no heading alvo). Clicar no `.cm-content` devolve foco e a unidade ativa volta a mostrar a fonte.
- **Títulos longos:** `.outline-item` quebra em várias linhas dentro do painel (`white-space: normal; overflow-wrap: anywhere; word-break: break-word; height: auto; width: 100%; box-sizing: border-box`), sem `ellipsis`/`nowrap`, sem largura mínima que force overflow; `#outline` com `overflow-y: auto; overflow-x: hidden; min-width: 0`; `ul/li` com `min-width: 0; max-width: 100%`. Título de 200 caracteres sem espaços quebra e permanece com `scrollWidth <= clientWidth` do sidebar; lista longa rola verticalmente; nenhum título aumenta a largura do sidebar nem causa rolagem horizontal da página.
- Testes devem **preservar o propósito** dos 81 atuais ajustando os que dependiam do comportamento antigo (ex.: testes de foco/revelação após clicar no índice; layout 1440/760; status). Todo teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`; saída pristine. Não commitar `.superpowers/`.

## Review Focus

1. **Ícone e status nunca sobrepostos:** aberto em cada faixa, `#outline-toggle` fica à direita da borda do sidebar (`x >= sidebarRight + 10`), visível e clicável; `#outline` começa em `x=0` sem reservar espaço de ícone; `#status` visível e fora do sidebar; clicar no ícone fecha/abre sem perder o alvo (teste 1000px aberto/fechado, 1440px, 760px).
2. **Grid por faixa:** 1440px aberto → sidebar em 0..260, `.cm-content` 820px, centro 720 (não 850), x>=300; 1000px aberto → editor em x=260, coluna 740px, centro 630, sem sobreposição; 760px aberto → sidebar sobreposto (x=0, largura 260), `.cm-content` continua 760px/centro 380, editor margin-left 0; redimensionar de 1440→760→1440 com sidebar aberto converge para cada faixa; sem `scrollWidth > innerWidth`.
3. **Foco limpa o preview:** com cursor num heading/negrito/cerca e editor focado, linha ativa mostra fonte; ao clicar no ícone (foco sai do conteúdo) todo o documento renderiza limpo (nenhuma linha com `#`, `**` ou crase; heading alvo do clique no índice continua sem `#`); clicar no `.cm-content` refoca e a linha ativa volta a revelar; perder foco para botão Copiar/diálogo também limpa; seleção/cursor preservados (copiar após refocar devolve markdown exato).
4. **Navegação e foco no sidebar:** clicar num item rola a seção ao topo sem mover cursor/seleção, painel aberto, foco fica no item do sidebar (`activeElement` é o botão do índice, não o editor), documento renderizado limpo; Escape a partir do item devolve foco ao ícone; ícone/Escape funcionam com os novos offsets.
5. **Títulos longos e regressão:** heading de 200+ caracteres sem espaços e com espaços quebra em várias linhas dentro dos 260px, `sidebar.scrollWidth <= sidebar.clientWidth`, item cresce em altura e não gera overflow horizontal da página; lista com muitos títulos rola verticalmente (`scrollHeight > clientHeight` com `overflow-y: auto`); todo o restante (tree/labels/updates/drop/copy/autosave) e os 81 testes atuais continuam verdes após ajustes.

---

### Task 1: CSS do ícone externo, grid responsivo e títulos longos no sidebar

**Files:**
- Modify: `index.html`
- Modify: `tests/outline.spec.js`

**Interfaces:**
- Consumes: markup/CSS existentes (`#outline-toggle`, `#outline`, `#status`, `#editor`, `.cm-content`, `body.outline-open`), testes atuais de outline (`tests/outline.spec.js`, especialmente testes 10, 11 e 16).
- Produces (CSS):
  - `#outline-toggle { transition: left 0.18s ease; }`; fechado `left: 12px`; `body.outline-open #outline-toggle { left: 272px; }` em `@media (min-width: 769px)`; em `@media (max-width: 768px)` `#outline { width: min(260px, 100vw - 48px); }` e `body.outline-open #outline-toggle { left: calc(min(260px, 100vw - 48px) + 12px); }`.
  - `#outline { padding: 12px 10px 16px; }` (sem reserva de topo para o ícone).
  - `#status`: fechado `left: 52px`; `body.outline-open #status { left: 312px; }` (fora do sidebar; em 1000px não sobrepõe o sidebar; verificar visibilidade/leitura).
  - Grid: remover `body.outline-open #editor { margin-left: 260px; }` global e aplicar `body.outline-open #editor { margin-left: 260px; }` somente em `@media (min-width: 769px) and (max-width: 1339px)`; `margin-left: 0` em larga (`>= 1340px`) e pequena (`<= 768px`), com `#editor { margin-left: 0; transition: margin-left 0.18s ease; }` fora das faixas.
  - Sidebar título longo: `#outline { overflow-y: auto; overflow-x: hidden; min-width: 0; }`; `.outline-tree, .outline-tree li { min-width: 0; max-width: 100%; }`; `.outline-item { white-space: normal; overflow-wrap: anywhere; word-break: break-word; height: auto; min-height: 0; width: 100%; max-width: 100%; box-sizing: border-box; }` (manter `overflow-wrap: anywhere` existente; remover qualquer `text-overflow`/`nowrap` se houver).
  - `@media (max-width: 768px)`: drawer sobreposto — sidebar continua fixo/z-index 20, `#editor { margin-left: 0 }`; o conteúdo não encolhe nem desloca ao abrir.

- [ ] **Step 1: Atualizar testes existentes e adicionar os novos testes falhando em `tests/outline.spec.js`**

Ajustar testes 10/11/16 ao novo comportamento e adicionar novos (todos com coleta de erros e `expect(errors).toEqual([])`; usar `settle` ~300 ms após cliques que disparam transição 0.18s; no teste 16 atualizar as expectativas de `#status` fechado `52px` / aberto `312px` e checar o ícone aberto em `x ~= 272`, à direita do sidebar, e que o status aberto segue visível e à direita do sidebar em 1000px):
- Teste 10 (1440px, larga): fechado → `.cm-content` largura ~820, centro ~720. Abrir → sidebar visível em x 0..260; `.cm-content` continua largura ~820 e centro ~720 (não 850!), bbox.x ~= 310 (>= 260); `#editor` marginLeft `0px`; `#outline-toggle` box x ~= 272 (>= navBox.x + navBox.width + 10); sem rolagem horizontal. Fechar → tudo como fechado.
- Teste 11 (760px, pequena/drawer): fechado → `.cm-content` largura ~760, centro ~380. Abrir → `#outline` visível, box x ~0, largura ~260 (`min(260, 760-48)=260`); `.cm-content` continua largura ~760 e centro ~380 (editor não desloca; marginLeft `0px`); sidebar fica sobreposto (navBox à esquerda do conteúdo, overlap permitido); `#outline-toggle` box x >= navBox.x + navBox.width + 8 e dentro da janela (`right <= 760`); sem rolagem horizontal da página. Fechar → sidebar oculto.
- Novo teste 17 (1000px, média): fechado → coluna ~820, centro 500. Abrir → sidebar em 0..260; `#editor` em x 260 (`marginLeft` `260px`); `.cm-content` largura ~740 (`1000-260`), x ~260, centro ~630; `#outline-toggle` x ~= 272, sem sobrepor sidebar; sem rolagem horizontal. (Status com texto é coberto pelo teste 16 atualizado no mesmo viewport 1000: aberto `left: 312px`, visível, x >= direita do sidebar, e toggle em `x=272`.) Fechar → coluna 820/centro 500.
- Novo teste 18 (resize com sidebar aberto): abrir em 1440 (larga) → coluna centro 720; `page.setViewportSize({width: 1000, height: 900})` com sidebar ainda aberto → layout médio converge (editor x=260, coluna ~740, centro ~630, ícone x ~= 272); `page.setViewportSize({width: 760, height: 900})` → pequena/drawer: sidebar visível sobreposto (largura 260), editor marginLeft `0px`, coluna largura ~760, centro ~380, ícone x >= navBox direita + 8; `page.setViewportSize({width: 1440, height: 900})` → larga: coluna 820 centro 720, ícone x ~= 272; sem rolagem horizontal em nenhum passo (usar `settle`).
- Novo teste 19 (títulos longos): viewport 1440; doc com título sem espaços de 200 caracteres (`# ` + "A".repeat(30) + "B".repeat(30) + ... ou 200), título longo com espaços e vários outros; abrir sidebar. O item do título sem espaços: altura do botão > 2× a altura de linha (~mais de 40px), `scrollWidth <= clientWidth` do sidebar (`#outline`), `button.getBoundingClientRect().right <= navBox.right`, texto completo visível (não truncado/ellipsis: `getComputedStyle(item).textOverflow !== "ellipsis"` e `whiteSpace !== "nowrap"`); o item com espaços também quebra (altura > 1 linha) e nenhum item ultrapassa a largura interna; `document.documentElement.scrollWidth <= window.innerWidth`; largura do sidebar continua ~260. Criar doc com ~40 títulos (`# Título 1` ... `# Título 40`) para também verificar rolagem vertical do sidebar: `nav.scrollHeight > nav.clientHeight`, `getComputedStyle(nav).overflowY === "auto"`, e rolar o item do título longo com `item.scrollIntoView()` mantém o item visível dentro do nav (ou simplesmente checar `scrollHeight > clientHeight` e que um item distante pode ser trazido para a viewport com `scrollIntoView`).

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/outline.spec.js --reporter=line`
Expected: FAIL nos novos testes de layout/ícone/títulos longos (CSS antigo: conteúdo deslocado em 1440, ícone em 12px sobre o sidebar em 1000/1440, etc.).

- [ ] **Step 3: Implementar o CSS em `index.html`**

- Aplicar as regras descritas em Interfaces (ícone/status, grid por faixa, padding do sidebar, título longo, `@media` larga/média/pequena). Manter todo o resto do CSS/JS intacto.
- Atenção: status aberto em larga/média `left: 312px` — à direita do sidebar (0..260) com folga 52px; verificar que não cria overflow horizontal (status `position: fixed`, `pointer-events:none`; pode usar `max-width: calc(100vw - 328px)`? Não adicionar complexidade além do necessário para o teste 1000px).
- Nada de JS de resize.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/outline.spec.js tests/base.spec.js tests/inline.spec.js tests/block.spec.js tests/table.spec.js tests/file-drop.spec.js tests/autosave.spec.js --reporter=line`
Expected: PASS (81 atuais + 3 novos = 84; os testes 10/11/16 ajustados passam).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/outline.spec.js
git commit -m "fix: move outline toggle outside sidebar and use responsive push grid with wrapping titles"
```

---

### Task 2: Foco fora do conteúdo limpa o live preview e navegação mantém foco no sidebar

**Files:**
- Modify: `index.html`
- Modify: `tests/outline.spec.js`

**Interfaces:**
- Consumes: CSS/markup da Task 1; `buildDecorations(state)` / `livePreview` StateField; `selectionTouches`; click handler de `#outline`; `setOutlineOpen`; helpers (`replaceDoc`, `readClipboard`, `openEditor`); constantes de seleção usadas por `buildDecorations` (`selectionTouches(state, from, to)` e `collectHiddenBlocks(state)`).
- Produces:
  - `function selectionTouches(state, from, to, focused = true): boolean` — quando `focused === false`, retorna `false`; quando `true`, comportamento atual. (Ou equivalente parametrizado; atualizar todos os pontos de `buildDecorations`/`collectHiddenBlocks` que hoje chamam `selectionTouches` para usarem o mesmo estado de foco; `state` pode carregar um campo/facet de foco se preferir.)
  - Estado de foco do editor no state (StateField/facet `editorFocused`, atualizado por `focus`/`blur` do `view.contentDOM` ou `ViewUpdate.focusChanged`), com `buildDecorations` e `collectHiddenBlocks` recebendo/consultando o foco; `livePreview.update` recalcula quando o foco mudar (inclusive `focusChanged`). Sem mudar documento ou seleção. (`livePreview` hoje recalcula em `docChanged || selection`; deve recalcular também em mudança de foco.)
  - Click handler de `#outline`: **não** chamar `view.focus()`; apenas validar pos, `line = view.state.doc.lineAt(pos)`, `view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) })`; o foco permanece no botão do item do sidebar, seleção/cursor preservados; o documento continua renderizado limpo (sem revelar fonte do heading nem do cursor antigo).
  - Sem alterar `setOutlineOpen` (Escape a partir de item focado volta foco ao toggle como hoje). Ao clicar em `.cm-content` (ou widgets), o foco volta ao conteúdo e a unidade ativa revela a fonte como antes.
- Nota de implementação: `view.hasFocus` pode estar stale dentro de update de foco; preferir registrar foco/blur do `contentDOM` (`focus`/`blur` listeners) ou usar `ViewUpdate.focusChanged` com um efeito no `StateField` de foco para forçar rebuild. Garantir que o rebuild de decorações em blur/focus não dispare `scheduleSave` (é só decoração; doc não muda). Evitar loops de foco.

- [ ] **Step 1: Ajustar testes existentes afetados e adicionar os novos falhando em `tests/outline.spec.js`**

Ajustar o que hoje assume que abrir o índice/clicar em item/focar elemento fora do conteúdo mantém a linha ativa com fonte à mostra (ex.: testes 12/13/16). Nos testes 12/13: após clicar no item, o heading alvo continua renderizado sem `#`/`##` e todo o conteúdo fica limpo; o foco fica no item do sidebar (`document.activeElement` é o botão do item, não dentro de `.cm-editor`); copiar pelo botão `#copy` (não depende de foco/seleção) devolve o doc original exato. Para provar que a navegação não moveu o cursor sem clicar no texto: refocar o conteúdo programaticamente com `await page.locator(".cm-content").focus()` (Playwright `.focus()` não clica; o CodeMirror restaura a seleção do state ao focar), então `insertText("Z")` e copiar → `text + "Z"` (cursor antigo no fim). Se no Edge o focus programático não preservar a seleção do CM, investigar e usar uma verificação equivalente que continue provando que o clique no item não alterou a seleção (não silenciar o requisito). Teste 16: checar offsets novos (`#status` fechado `52px`, aberto `312px`; toggle aberto `x=272`) e foco; não há mais chamada de `view.focus()` no clique de item.
- Novos testes:
  - Teste 20 (foco limpa preview): viewport 1000; doc `# Título\n\n**forte** texto\n\n```js\nconst x = 1;\n```\n\nparagrafo final`; inserir; focar `.cm-content` e posicionar cursor na linha do heading (ex.: `Control+Home` ou setas) → a linha do heading mostra `#` (unidade ativa em fonte) e as demais renderizadas; clicar no `#outline-toggle` (abre índice, foco sai do conteúdo) → nenhuma `.cm-line` contém `# Título`, `**forte**` ou crases; o heading aparece renderizado como `Título` com classe `.cm-heading`; texto/cópia exatos (copiar via botão `#copy` e `readClipboard`); clicar no `.cm-content` (foca o conteúdo) → a linha ativa volta a revelar `# ` no heading (ou na linha clicada) enquanto as demais seguem renderizadas; clicar no botão `#copy` (tira foco do conteúdo) → preview volta a ficar limpo (heading sem `#`), com status de copiar normal.
  - Teste 21 (clique no índice mantém foco no sidebar e preview limpo; Escape devolve ao ícone): viewport 1000; doc longo (`# Começo`, filler, `## Alvo`, filler, parágrafo final); focar conteúdo, `Control+End`; abrir índice (clique no toggle → foco sai do conteúdo, preview limpo); clicar no item `Alvo` → `#outline` aberto, scrollTop > 0, heading `Alvo` renderizado sem `##`, `document.activeElement` é o botão do item do índice (não dentro de `.cm-editor`), `.cm-content` não contém a linha em fonte; copiar via botão `#copy` → doc original exato; pressionar `Escape` com foco no item → painel fecha e foco vai para `#outline-toggle` (`toBeFocused`).
  - Teste 22 (diálogo tira foco e limpa preview): viewport 1000; `installDropStub`; digitar `# Nota\n\n**forte**` e posicionar cursor na linha do heading (`Control+Home`) → fonte visível; dropar arquivo `notas.md` com conteúdo (`dropFile`) → diálogo `#unsaved-dialog` aberto (foco sai do conteúdo) → nenhuma `.cm-line` contém `#`/`**` (preview limpo por trás); Escape fecha o diálogo mantendo `# Nota\n\n**forte**` via botão copiar; `await page.locator(".cm-content").focus()`? não é necessário.
  - Teste 23 (regressão: refocar conteúdo restaura revelação): viewport 1000; doc `# Um\n\n**negrito**`; clicar no toggle (abre, preview limpo); clicar no `.cm-content` → foco no conteúdo; posicionar cursor no heading (`Control+Home`) → heading mostra `# Um` (revelado) e a outra linha renderizada; copiar (Ctrl+A/Ctrl+C) doc exato.
  - Teste 24 (foco após abrir arquivo por drop): `installDropStub`, dropar `notas.md` com `# Nota\n\n**forte**` (doc vazio → abre sem diálogo, app foca o editor); `Control+Home` → heading mostra `# Nota` (unidade ativa revelada, foco=true após setState); clicar no toggle → preview limpo (`# Nota` vira `Nota`); fechar. Status do arquivo salvo e sem erros.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/outline.spec.js --reporter=line`
Expected: FAIL nos novos testes de foco (hoje blur mantém seleção revelando fonte; clique no item devolve foco ao editor).

- [ ] **Step 3: Implementar foco no live preview, click handler e ajustes de testes**

- Adicionar estado de foco do editor ao `livePreview` (ex.: StateField/facet `editorFocused` ou `focused` embutido): iniciar com estado real (`view.hasFocus` não disponível na criação; iniciar `false` e o `view.focus()` inicial dispara evento de foco → rebuild; ou iniciar `true`? O editor chama `view.focus()` na criação; o certo é refletir o DOM: listeners `focus`/`blur` no `view.contentDOM` (registrados em `editorExtensions` via `EditorView.domEventHandlers` ou `ViewPlugin`) que despacham um efeito de state; `focus` → `true`, `blur` → `false`. O rebuild precisa ver o foco já atualizado. Em `EditorView.updateListener` ou no próprio effect, force recompute do StateField de decorações (`livePreview.update` recalcula se efeito de foco presente; um StateField separado `editorFocused` é lido por `buildDecorations(state)` via `state.field(editorFocused)`; como `livePreview` é outro StateField, sua `update` deve recalcular quando o campo de foco mudou — mais simples: fazer `livePreview.update` recalcular em `tr.docChanged || tr.selection || tr.startState.field(focusField) !== tr.state.field(focusField)`, ou unificar: `buildDecorations(state)` consulta `state.field(focusField, false) ?? true`).
- `buildDecorations` e `collectHiddenBlocks` usam `focused` (via `selectionTouches` parametrizado ou helper local) para decidir se a seleção revela fonte/widgets. Sem foco: `selectionTouches` sempre `false` (incluindo headings, ênfase, links, imagens, tasks, código, tabelas, citações, hr, blockquotes); nenhum nó "fonte" é escolhido; todo o documento usa os ramos render. Com foco: regra atual intacta.
- Click handler de `#outline`: remover `view.focus()`; manter validação e `view.dispatch({ effects: EditorView.scrollIntoView(...) })`; foco permanece no item clicado. (Clique em widget/tabela/código dentro do conteúdo continua chamando `view.focus()` como hoje, pois é interação no editor.)
- Verificar que perda de foco não dispara auto-save (não muda doc) e que o botão copiar/diálogo continuam funcionando.
- `view.setState` em `openDroppedFile` recria o state: se o estado de foco for um StateField no state, ele reseta no create; o fluxo de abertura chama `view.focus()` logo depois e o editor deve ficar com foco=true. Garantir que, ao abrir arquivo já com o editor focado, o preview continue revelando a linha ativa (ex.: `create: () => true` para o campo de foco — já que a view foca ao iniciar/abrir — ou sincronizar com `view.hasFocus` após `setState`). Teste rápido: com editor focado e doc aberto por drop, posicionar cursor num heading e ver a fonte; ao desfocar (clicar no ícone) deve limpar.
- Ajustar testes existentes afetados (12/13/16 e qualquer outro que dependa de foco) conforme a nova regra, mantendo as asserções de navegação/cópia exata/seleção preservada. Atualizar contagem esperada.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test --reporter=line`
Expected: PASS (todos os specs; 84 da Task 1 + 5 novos = 89, sujeito a eventuais ajustes de testes existentes sem perda de cobertura).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/outline.spec.js
git commit -m "fix: render clean live preview when editor loses focus and keep sidebar focus on outline navigation"
```
