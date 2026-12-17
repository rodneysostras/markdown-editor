# Drawer de tarefas à direita — Design

## Intenção e por quê

Adicionar um drawer à direita com o mesmo comportamento e identidade visual do índice de títulos à esquerda: sempre oculto por padrão, aberto por um ícone no topo, mostrando as tasks do markdown (`[ ]`/`[x]`) em árvore hierárquica pelas seções de heading, permitindo marcar/desmarcar direto no drawer e refletindo a mudança no conteúdo markdown. O editor continua um único `index.html` Notepad-estilizado, com markdown como fonte e cópia exata.

## Abordagens

1. **Segundo drawer simétrico extraído da árvore Lezer (escolhida):** um `<nav>` fixo à direita (260px) com `transform`, ícone de alternância no topo direito fora da caixa do drawer, botões de task com checkbox que despacham troca de 3 caracteres `[ ]`↔`[x]` no documento (mesmo mecanismo do widget inline); tasks vêm dos nós `Task`/`TaskMarker` da árvore de sintaxe já usada pelo live preview.
2. Reutilizar o próprio widget de checkbox inline / alterar o preview: rejeitado; o drawer é uma visão separada, somente leitura do layout e escrita pontual no texto.
3. Extrair as tasks por regex no texto: rejeitado; a árvore Lezer já dá posições exatas e ignora cercas de código/blocos.

## Comportamento

### Estrutura e identidade visual
- Markup: `<button id="tasks-toggle" type="button" aria-label="Tarefas" aria-controls="tasks" aria-expanded="false" title="Tarefas">` com SVG inline estático (`aria-hidden="true"`, ícone de lista com caixas) e `<nav id="tasks" aria-label="Tarefas" aria-hidden="true" inert></nav>`. Fechado = sem `.open`, `inert`, `aria-hidden="true"`, botão `aria-expanded="false"`; aberto = `.open`, sem `inert`, `aria-hidden="false"`, `aria-expanded="true"`.
- `#tasks` fixo à direita, `top: 0; right: 0; bottom: 0`, largura 260px (pequena: `min(260px, 100vw - 48px)`), fundo/tinta do tema, borda esquerda `1px solid var(--border)`, padding `12px 10px 16px`, `overflow-y: auto; overflow-x: hidden; min-width: 0`, z-index 20, `transform: translateX(100%)` fechado → `translateX(0)` aberto, `visibility` + transição ~0,18 s espelhando `#outline`.
- Itens e árvore reutilizam as classes visuais do índice: `.outline-tree` aninhado com indentação/linha guia à esquerda, botões com hover/foco visíveis, vazio "Sem tarefas". Botões de task têm área de toque confortável e rótulo que quebra em várias linhas (`white-space: normal; overflow-wrap: anywhere; word-break: break-word; height: auto`), igual aos títulos longos do índice.
- **Cabeçalho direito:** o botão `#copy` ("Copiar markdown") e o ícone `#tasks-toggle` ficam juntos num contêiner fixo `#top-right` (`top: 12px; right: 16px; display: flex; align-items: center; gap: 8px; z-index: 30; transition: right 0.18s ease`), na ordem `[#copy][#tasks-toggle]`. Fechado: `right: 16px` (ícone na borda direita; "Copiar markdown" imediatamente à esquerda). Com o drawer de tarefas aberto: `body.tasks-open #top-right { right: 272px; }` (≥769px) ou `right: calc(min(260px, 100vw - 48px) + 12px)` (≤768px), então o grupo desliza para a esquerda e o ícone fica imediatamente à esquerda do drawer (nunca dentro/sobre os itens), com o "Copiar markdown" à sua esquerda (permanece visível fora do drawer em larguras normais; em janela muito estreita pode sair pela borda). O ícone tem 28×28 e o mesmo estilo/hover/focus-visible do `#outline-toggle`; `#copy` mantém a aparência atual sem posicionamento fixo próprio. O `#status` (topo esquerdo) não muda.

### Layout com os dois drawers
- Sidebar esquerdo (`#outline`, 260px) e drawer direito (`#tasks`, 260px) são calhas simétricas; o conteúdo `.cm-content` continua centralizado na área restante com largura máxima 820px. Classes no `body`: `outline-open` (existente) e nova `tasks-open`.
- **Larga — janela ≥ 1340px** (`820 + 2×260 = 1340`): com qualquer combinação (só índice, só tarefas, ambos), `#editor` mantém `margin-left: 0; margin-right: 0`; os drawers abertos ocupam as bordas (0..260 e `janela-260..janela`) e o conteúdo permanece com 820px centralizado na janela, sem deslocar nem encolher e sem sobreposição (em 1340px os drawers encostam nas bordas da coluna; em 1440px coluna em x=310..1130). Um drawer fechado está apenas oculto, sem reservar espaço.
- **Média — 769px ≤ janela ≤ 1339px:** cada drawer aberto reserva 260px do seu lado: `body.outline-open #editor { margin-left: 260px; }`, `body.tasks-open #editor { margin-right: 260px; }`; a coluna é centralizada e encolhe na área restante. Só tarefas aberto em 1000px → editor 0..740, coluna 740 centralizada em 370; ambos abertos em 1000px → editor 260..740 (480px), coluna 480 centralizada em 500. Sem sobreposição enquanto o drawer estiver no modo empurrão.
- **Pequena — janela ≤ 768px:** drawers são sobrepostos (overlay): `#outline, #tasks { width: min(260px, 100vw - 48px); }`, `body.outline-open #editor, body.tasks-open #editor { margin-left: 0; margin-right: 0; }`; o conteúdo não desloca nem encolhe (em 760px continua 760px/centro 380), mesmo com ambos abertos (cada drawer cobre seu lado do conteúdo).
- Sem rolagem horizontal da página (`scrollWidth <= innerWidth`) em nenhum estado/largura; redimensionar com drawers abertos aplica a regra da largura corrente só com CSS (`@media` + classes `outline-open`/`tasks-open`), sem JS de resize. Transições de margem/transform/`right` ~0,18 s. Fechar/abrir um drawer não fecha o outro; os dois podem ficar abertos ao mesmo tempo.

### Conteúdo e árvore de tarefas
- Fonte: árvore Lezer (`ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state)`), nós `Task`/`TaskMarker` na ordem do documento. Cada task tem `pos` (posição do `TaskMarker`, para alternar e rolar), `checked` (`[x]`/`[X]`), `label` (texto do item de lista/task sem o marcador de lista, sem `[ ]`/`[x]` e sem marcadores inline de ênfase/riscado/código/links, mesma limpeza do índice: reutilizar `headingLabel` incluindo `TaskMarker` no conjunto de nós pulados; texto normalizado em espaços, trim). Tasks dentro de cercas de código não existem na árvore; tasks em célula de tabela não são task list no GFM (continuam literais no conteúdo e não aparecem no drawer). Tasks com rótulo vazio são ignoradas. Tasks em qualquer `ListItem` (inclusive listas ordenadas) aparecem normalmente.
- Hierarquia por headings ATX (mesma regra do índice: pilha de níveis; Setext fica fora): cada heading ATX define uma seção; tasks pertencem à seção do heading ATX anterior mais próximo; headings aninham por nível. Uma seção é mostrada se tem pelo menos uma task própria ou em subseção. Guardando a ordem do documento: uma task que aparece antes de uma subseção fica antes dela; a subseção vem depois; se não há heading ATX antes de uma task, ela aparece na raiz do drawer (sem heading inventado). Seções sem tasks são omitidas (não aparecem vazias). O rótulo do heading é limpo como no índice. Ex.:
  ```
  # Projeto
    ☐ Revisar issue
    ## Fase 1
      ☐ Testar API
  # Sem tarefas            (omitido)
    ## Também vazia        (omitido)
  # Outro
    ☑ Fazer deploy
  ```
  DOM (espelhando o índice): raiz `<ul class="outline-tree">` > `<li>`; task: `<li class="tasks-task"><div class="tasks-row"><input type="checkbox" class="tasks-checkbox" data-pos="<markerPos>" aria-label="Marcar tarefa"><button type="button" class="outline-item tasks-item" data-pos="<markerPos>">rótulo</button></div></li>`; heading-seção com tasks: `<li class="tasks-section"><button type="button" class="outline-item tasks-heading" data-pos="<headingPos>">rótulo do heading</button><ul class="outline-tree">...</ul></li>`; vazio: `<p class="outline-empty">Sem tarefas</p>`. Inputs `.tasks-checkbox` marcados conforme `[x]`/`[X]`. Todo DOM via `createElement`/`textContent` (nunca `innerHTML` com conteúdo do documento).
- Alternar task no drawer: no evento `change` delegado em `#tasks` para `input.tasks-checkbox`, ler `pos = Number(input.dataset.pos)`, validar `Number.isFinite(pos)` e `0 <= pos <= doc.length - 3` e que o texto em `pos..pos+3` é `[ ]`/`[x]`/`[X]`; se inválido, apenas re-renderizar/restaurar e não alterar o doc; senão despachar `view.dispatch({changes: {from: pos, to: pos + 3, insert: atual === "[ ]" ? "[x]" : "[ ]"}})` — sem mexer em seleção nem foco no editor. O documento muda; o preview inline de checkbox reflete a mesma posição, auto-save/Ctrl+S/cópia reagem normalmente. A árvore do drawer re-renderiza em `update.docChanged` e o foco permanece no checkbox da task alternada (`renderTasks` guarda o `data-pos` do checkbox focado antes de reconstruir e refoca o novo checkbox correspondente com `focus({preventScroll: true})` se o foco estava em um checkbox do drawer), permitindo marcar várias em sequência sem refocar. O preview fica limpo porque o foco está fora do conteúdo.
- Clique no texto da task (`button.tasks-item`) ou no nome do heading (`button.tasks-heading`) apenas rola até a linha: valida `data-pos`, `const line = view.state.doc.lineAt(pos)`, `view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start" }) })`; NÃO chama `view.focus()`; foco permanece no botão do drawer, painel aberto, seleção/cursor do editor preservados, preview continua limpo (consistente com o índice).
- Atualização ao vivo: recalcular em `create` (ao criar a view), `update.docChanged` (digitação, colar, undo/redo, toggle inline, checkbox do drawer), e após abrir arquivo (`view.setState` em `openDroppedFile`), preservando estado aberto/fechado e restauração de foco do checkbox quando aplicável; sem persistência entre recargas.
- Interação global/teclado: `Escape` — se `#unsaved-dialog` estiver aberto, ignora; senão, se o foco estiver dentro de um drawer aberto, fecha esse drawer (devolve foco ao respectivo toggle se o foco estava dentro dele); se o foco não está em nenhum drawer, fecha todo drawer aberto (índice e/ou tarefas) sem roubar foco. O toggle é `<button>` nativo (clique/teclado). Abrir drawer por clique no ícone tira o foco do conteúdo → preview limpo (regra atual). `#tasks` fechado fica `inert` e fora da ordem de tabulação.
- Sem tasks: drawer mostra "Sem tarefas" e o ícone continua disponível.

## Fora de escopo

- Criar/remover/reordenar tasks pelo drawer, editar texto da task pelo drawer, filtros (só abertas/concluídas), contador de progresso, persistir aberto/fechado, sincronizar posição de rolagem, mudar o widget inline de checkbox ou o comportamento de tabela/GFM, tarefas em listas ordenadas como caso especial, animações além das transições existentes, atalhos de teclado dedicados.

## Decisões deixadas ao construtor

- Valores exatos de `gap`/tamanho do ícone/estilos internos da linha de task (checkbox + texto) e espaçamentos da lista; reutilizar as classes/estilos de `.outline-tree`/`.outline-item` na medida do possível, mantendo a identidade visual do índice.
- Ícone SVG estático do botão "Tarefas" (lista com caixas) e `aria-label` do checkbox (pode usar "Marcar tarefa").
- Mecânica exata de preservar foco no checkbox durante o rebuild do drawer (restaurar por `data-pos` ou atualização in-place) e de agrupar a construção da árvore de tasks (reuso das funções de heading `outlineHeadings`/`headingLabel`), contanto que os comportamentos e testes abaixo passem.
