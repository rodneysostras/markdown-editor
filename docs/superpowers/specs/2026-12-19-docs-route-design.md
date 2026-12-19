# Rota `#/docs.md` com guia congelado — Design

## Intenção e por quê

Substituir o `public/doc.html` standalone por documentação viva dentro do próprio editor: acessar `#/docs.md` carrega um markdown fixo, bloqueado para edição, renderizado pelo live preview atual. O guia mostra a sintaxe suportada com exemplos de código e resultados renderizados.

## Objetivos

- Rota `#/docs.md` abre o guia fixo no editor existente, sem IndexedDB, sem servidor separado, sem `fetch` e sem página HTML paralela.
- Conteúdo do guia empacotado no bundle single-file via import `?raw`; funciona em HTTP, `file://` e offline/PWA.
- Modo congelado real: sem digitação, colagem, undo/redo, checkbox, clique que revele fonte, edição por widget ou drop que trate o guia como documento não salvo.
- Status `docs.md · Somente leitura`; índice e cópia do markdown continuam funcionando.
- Remover `public/doc.html` e `tests/doc.spec.js`.
- Guia em português cobrindo todos os recursos suportados com sintaxe + exemplo renderizado.

## Não-objetivos

- Rota limpa `/docs.md`, mudanças em `404.html` ou middleware no Vite.
- Novo tema, dependência npm, persistência do guia ou editor de conteúdo do guia.
- Alterar comportamento de links compartilhados (`shared/...`) ou arquivos locais somente leitura existentes.
- Novo botão/link no chrome para abrir o guia; acesso é pela URL `#/docs.md`.
- Bloquear download/Ctrl+S ou compartilhamento no modo docs; mantém semântica atual de `readOnly` (quando aplicável).

## Abordagens

1. **Rota hash + guia empacotado + modo congelado via `Compartment` (escolhida).** Menor mudança arquitetural; reusa rotas, editor, preview, índice; conteúdo estático garante imutabilidade mesmo offline.
2. **Página separada `doc.html` (anterior).** Descartada pelo usuário; duplica estilos/conteúdo e não exercita o editor real.
3. **Buscar `docs.md` público em runtime.** Descartada: falha em `file://`, exige rede/cache PWA e permitiria divergência entre arquivo servido e build.

## Rota e carregamento

- `routes.js`: `export const DOCS_ROUTE = "docs.md"`; `isDocsRoute(route)`; `routeFromHash` reconhece exatamente `#/docs.md`.
- `readStartupRoute`: aceita hash `docs.md` em qualquer protocolo (inclusive `file://`); demais rotas hash continuam restritas a HTTP(S). `#/docs.md` não é reescrito para pathname.
- `main.js` no startup: `isDocsRoute` antes de shared/openRoute.
- `documents.js`:
  - `applyDocsDocument()`: cancela timer/save pendente, zera estado de escrita, `fileHandle = null`, `fileName = "docs.md"`, `readOnly = true`, `frozen = true`, `setCurrentRoute(DOCS_ROUTE)`, carrega `DOCS_MARKDOWN` sem focar (`loadEditorDocument(DOCS_MARKDOWN, { focus: false })`), aplica `setEditorFrozen(view, true)`, `showFileStatus("Somente leitura")`.
  - `openDocsRoute()`: fecha diálogos (share limit, not found, invalid share) e aplica.
  - `handlePopState`: rota docs abre via `openDocsRoute` após o flush de arquivo pendente normal.
  - `applyRouteDocument`/`applySharedDocument`/`resetToEmptyDocument`/`openDroppedFile` limpam `state.frozen = false` (novo `EditorState` já nasce não congelado).
- `state.js`: novo campo `frozen: false`.

## Modo congelado

- `editor.js`: `frozenCompartment = new Compartment()`; `editorExtensions` inclui `frozenCompartment.of([])`.
  - `setEditorFrozen(view, frozen)`: dispatch com `frozenCompartment.reconfigure(frozen ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [])`, `setEditorFocused.of(false)` e `refreshPreview.of(null)`.
  - `focusHandler` ignora foco quando `view.state.readOnly`.
- `editor-state.js`: `previewFocused(state)` retorna `false` quando `state.readOnly`; caso contrário `state.field(editorFocused, false) ?? true`.
- `decorations.js`: usa `previewFocused(state)` em `collectHiddenBlocks` e `createDecorationContext`, então em docs tudo fica sempre renderizado (nunca fonte crua por seleção/click), inclusive tabelas, cercas, comentários, HTML e footnotes.
- Widgets consultam `view.state.readOnly`:
  - `AlertTitleWidget`: clique não posiciona cursor/foca.
  - `CodeBlockWidget`/Mermaid: `revealBlockSource` retorna sem revelar/focar.
  - `TableWidget`: clique não revela/foca.
  - `TaskCheckboxWidget`: `disabled = true`, sem listener de clique.
- Drawer de tarefas: `buildTaskList(entries, { disabled = false } = {})` marca checkboxes `disabled`; `renderTasks` passa `{ disabled: state.frozen }`; `handleTasksChange` ignora quando `state.frozen`.
- CSS `markdown-lists.css`: `.cm-task-checkbox:disabled { opacity: 1; cursor: default; }`.
- Drop: `confirmReplaceCurrent` retorna `true` imediatamente quando `state.frozen` (não pergunta “não salvo”); `openDroppedFile` limpa `state.frozen` antes de `setDroppedDocument`.
- `loadEditorDocument(text, { focus = true } = {})`: foco opcional; docs usa `focus: false`.

## Conteúdo do guia

- `src/domains/docs/guide.md` + `src/domains/docs/guide.js`:
  ```js
  import guide from "./guide.md?raw";
  export const DOCS_MARKDOWN = guide;
  ```
- Markdown em português, standalone (sem assets externos/rede), cobrindo com bloco de sintaxe e exemplo renderizado:
  - Títulos; Formatação de texto (negrito, itálico, tachado, aninhado, sub, sup, ins); Citações; Alertas (5 tipos válidos em blockquotes separados); Código inline e blocos; Cores (HEX/RGB/HSL); Links/autolinks; Imagens; Listas ordenadas/não ordenadas/aninhadas; Listas de tarefas; Tabelas; Menções e referências; Emojis (subconjunto curado); HTML inline seguro + exemplos literais de tags fora da whitelist; Comentários HTML; Notas de rodapé (adaptação local); Mermaid; Escapes e quebras de linha; Limitações GitHub-only.
- Exemplos usam a própria sintaxe suportada (ex.: alertas como blockquotes reais, tabela real, tarefas reais) e cercas de código mostram a sintaxe.
- Mermaid: um bloco simples `graph TD`; em ambiente sem CDN cai no fallback de código existente.

## Verificação

- Novo `tests/docs-route.spec.js`:
  - `#/docs.md` via HTTP e `file://` carrega conteúdo, status `docs.md · Somente leitura`, `contenteditable="false"`, índice populado.
  - Digitação, colagem, undo/redo não alteram doc; cópia via Ctrl+A/Ctrl+C e botão copiar devolve o markdown exato do guia (comparado ao arquivo fonte normalizado LF).
  - Cliques em tabela, código, Mermaid, título de alerta e checkbox inline não revelam fonte nem alteram markdown; checkbox inline e checkboxes do drawer de tarefas ficam `disabled`/marcados corretamente.
  - Drop de arquivo a partir de docs abre o arquivo sem diálogo de não salvo e volta a ser editável; navegar para `#/` limpa e descongela; reload em `#/docs.md` restaura.
  - Conteúdo final: seções encontradas no outline, exemplos renderizados (5 alertas, formatação, swatches, tabela, listas aninhadas, tarefas, emojis, menção/ref, HTML seguro, footnotes, code block, Mermaid via stub CDN), sem erros de página/console.
- `tests/doc.spec.js` removido; `public/doc.html` removido.
- Suíte completa Chromium + Biome + build verdes.
