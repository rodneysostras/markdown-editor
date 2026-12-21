# Ícone de docs, Tab em listas e banners superseded — Design

## Intenção e por quê

Fechar três ajustes de usabilidade/higiene após a rota `#/docs.md`:

1. Atalho visível no topo para abrir o guia (`#/docs.md`) ao lado de Compartilhar.
2. Tab em lista no editor deve aninhar o item (alinhar) em vez de tirar foco do editor; Shift+Tab desaninha.
3. Marcar a spec/plano antigos de `doc.html` como superseded pela rota `#/docs.md`.

## 1. Ícone de documentação no topbar

- `src/domains/layout/header-meta.html`: adicionar `<a id="docs-link" href="#/docs.md" aria-label="Documentação" title="Documentação">` com SVG 16×16 de documento (stroke `currentColor`, `aria-hidden="true"`, `focusable="false"`), imediatamente após `#share` e antes de `#tasks-toggle`.
- `src/domains/layout/layout.css`: incluir `#docs-link` nas regras dos botões de ícone (`outline-toggle`, `tasks-toggle`, `share`): `inline-flex`, `28×28`, `box-sizing: border-box`, `padding: 0`, borda/fundo/raio/cursor/opacidade, hover e `focus-visible`; `#docs-link { text-decoration: none; }`.
- `src/domains/layout/header.js`:
  - `const docsLinkEl = document.getElementById("docs-link"); let docsLinkWidth = 28;`
  - medir `docsLinkWidth` em `measureHeaderParts` quando visível.
  - `updateActionVisibility`: controles de compartilhamento passam a incluir `shareButtonWidth + 8 + docsLinkWidth`; `docsLinkEl.style.display = showShare ? "" : "none"` (mesma visibilidade de `#share` em compacto); incluir `8 + docsLinkWidth` em `minWidth` e `copyMinWidth` (ambos ramos).
- A navegação usa o próprio `<a href="#/docs.md">`; `hashchange`/rota existente abre o guia congelado. Sem handler JS novo.
- Ordem esperada em `#top-right`: `doc-count`, `copy`, `share`, `docs-link`, `tasks-toggle`.
- Acessibilidade: link focável, rótulo/título "Documentação", ícone 16×16, alvo 28×28, `focus-visible` como os demais controles.

## 2. Tab/Shift+Tab em listas

- `src/domains/editor/editor.js`: importar `indentWithTab` de `@codemirror/commands` e incluí-lo no keymap: `keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab])`.
- Com `indentUnit` padrão de 2 espaços do markdown, Tab em `- dois` gera `  - dois`, reconhecido como lista aninhada (profundidade 2, marcador `◦`, padding 24px). Shift+Tab remove o recuo e volta à profundidade 1 (`•`).
- Foco permanece no `.cm-content`; não muda para `BODY`/botões.
- Em docs congelado, `indentMore`/`indentLess` retornam `false` por `EditorState.readOnly`, sem alterar o guia.
- Fora de listas, Tab continua sendo indentação padrão do editor (comportamento do `indentWithTab`).

## 3. Docs superseded

- Adicionar banner no topo de `docs/superpowers/specs/2026-12-19-github-visual-syntax-design.md` e `docs/superpowers/plans/2026-12-19-github-visual-syntax.md`:
  `> **Superseded em 2026-12-19:** a entrega de public/doc.html foi substituída pela rota #/docs.md — ver docs/superpowers/specs/2026-12-19-docs-route-design.md e docs/superpowers/plans/2026-12-19-docs-route.md.`
- Conteúdo histórico permanece para registro; não alterar código.

## Fora de escopo

- Limpar `test-results/` ignorado ou reescrever histórico git.
- Mudar aparência/tema do topbar ou o comportamento do botão Compartilhar.
- Alterar a rota docs ou seu conteúdo.

## Verificação

- Novo teste do `#docs-link` (visível 1000px, 28×28, `aria-label`/`title`/`href`, SVG, clique/Enter levam a `#/docs.md` congelado) e atualização de testes de header/doc-count (ordem dos children, visibilidade compacta, boxes).
- Novo teste em `tests/lists.spec.js`: Tab aninha e mantém foco; Shift+Tab desaninha; copiar devolve fonte exata nos dois estados; `readOnly` não impactado.
- Suíte completa Chromium + Biome + build verdes.
