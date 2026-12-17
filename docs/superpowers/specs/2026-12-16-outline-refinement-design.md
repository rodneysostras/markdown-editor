# Índice lateral — refinamento (ícone, grid, foco, títulos longos)

## Intenção e por quê

Corrigir a experiência do índice lateral após uso real:

1. O ícone de abrir o índice não pode ficar dentro/sobre os itens quando aberto; deve ficar do lado de fora do sidebar.
2. O sidebar só pode sobrepor o conteúdo em tela pequena; em tela grande o conteúdo deve permanecer visualmente centralizado na janela (não deslocado para a direita quando há espaço vazio sobrando).
3. Ao sair o foco do conteúdo (ícone, sidebar, copiar, diálogo), o editor não deve continuar revelando o markdown puro da linha do cursor. Só a unidade ativa continua mostrando a fonte enquanto o editor está focado.
4. Títulos longos no índice precisam quebrar/expandir em várias linhas, rolar verticalmente e nunca cortar ou gerar rolagem horizontal.

## Comportamento

### Ícone fora do sidebar
- O botão `#outline-toggle` é um controle fixo no topo esquerdo, fora da caixa do `<nav id="outline">`.
- Fechado: `left: 12px`, `top: 12px`.
- Aberto: `left: sidebarWidth + 12px` (ex.: 260 + 12 = 272px), deslocando junto com o sidebar (~0,18 s). Assim nunca cobre os itens; o sidebar não tem padding reservado ao ícone (padding-top menor, suficiente para os itens).
- `#status` continua sempre visível à direita do ícone atual: fechado ~52px, aberto ~312px (ou `sidebarWidth + 12 + 40`), sem sobrepor o sidebar nem o editor. Em janela pequena com drawer, o status fica à direita do ícone (pode ficar sobre a área do editor, como hoje).
- O ícone mantém nome "Índice", `aria-expanded`, `aria-controls`, foco visível e `z-index` acima do sidebar.

### Grid e breakpoints
Layout desktop de três faixas com largura fixa do sidebar `S = 260px` e largura da coluna de leitura `C = 820px`. Mantém-se o container central do editor com `.cm-content { max-width: 820px; margin: 0 auto }`; o comportamento da coluna é controlado por margem/posição do editor e do sidebar:

- **Larga — janela ≥ 1340px** (`C + 2S = 1340`): o sidebar aberto ocupa a calha esquerda de 260px; o editor **não** desloca e o conteúdo continua centralizado na janela (em 1440px, coluna em x=310..1130, centro 720). O sidebar não empurra nem encolhe o texto; fica ao lado, na calha vazia. Fechado: tudo como hoje (conteúdo centrado na janela).
- **Média — 769px ≤ janela < 1340px**: não há calha sobrando; o sidebar aberto ocupa 260px e a área do editor passa a ser `janela − 260px` (`#editor` deslocado para x=260), com a coluna centralizada e encolhendo dentro dela (ex.: em 1000px, coluna 740px centralizada em 630px; em 760px? não, 760 é pequena). Sem sobreposição; fechado: coluna centralizada na janela.
- **Pequena — janela ≤ 768px**: o sidebar aberto fica **sobreposto** ao conteúdo (drawer), sem mudar o layout do editor; largura do sidebar `min(260px, 100vw − 48px)` para o ícone externo caber à direita; fundo opaco do tema; sem empurrar a coluna. Fechado: layout normal. O conteúdo pode ficar sob o drawer (overlay) e a interação de clique em item continua.
- Em qualquer faixa, sem rolagem horizontal da página (`scrollWidth <= innerWidth`). O mesmo vale ao redimensionar com o sidebar aberto/fechado (transições CSS puras com breakpoints em `@media`; sem JS de resize).
- O CSS atual de `body.outline-open #editor { margin-left: 260px }` passa a valer apenas na faixa média; `.cm-content` continua `max-width: 820px; margin: 0 auto` centralizado no editor.

### Foco fora do conteúdo
- O live preview passa a usar a unidade ativa somente quando o editor está focado (`view.hasFocus`, via evento de foco/blur do `contentDOM` ou `ViewUpdate.focusChanged`): com foco, comportamento atual (cursor/seleção revela a fonte dos nós tocados); sem foco (clique no ícone, item do índice, sidebar, botão copiar, diálogo, foco em qualquer lugar fora do conteúdo), **tudo renderiza limpo** — nenhum nó mostra `#`, `**`, crases, cercas ou pipes; estilos (negrito, heading, código, tabela, etc.) continuam aplicados.
- Ao focar o editor novamente, a unidade ativa (cursor/seleção) revela a fonte como hoje.
- O estado de foco entra no recálculo das decorações (StateField ou efeito no state; ex.: foco/blur disparam rebuild via `focusChanged`/listener em `focus` e `blur` do `contentDOM`, com `EditorView.domEventHandlers` ou equivalente). `view.hasFocus` só é confiável após o DOM refletir o foco; usar o estado do evento de foco/blur ou `ViewUpdate.focusChanged` que o CodeMirror fornece.
- Consequências esperadas: abrir o índice (clique no ícone tira o foco do conteúdo) deixa o documento todo renderizado; clicar num item do índice mantém o foco no item (não devolver foco ao editor no clique de navegação — o clique rola até a seção e mantém a seleção/cursor, mas o foco fica no sidebar, então tudo continua limpo); ao clicar no texto, o foco volta ao conteúdo e a linha ativa revela a fonte.
- Testes existentes que dependiam de revelação da linha ativa após clicar no ícone precisam ser revistos: navegação no índice não pode mais revelar o heading; cópia/edição continua exigindo foco no conteúdo (clicar em `.cm-content` antes de Ctrl+A/C já é o padrão dos helpers).
- O diálogo de conteúdo não salvo também tira o foco do conteúdo; com o editor sem foco, o preview deve ficar limpo por trás do diálogo.

### Títulos longos no sidebar
- `.outline-item` quebra em múltiplas linhas dentro da largura do painel (`white-space: normal; overflow-wrap: anywhere; word-break: break-word; height: auto`), sem truncamento/ellipsis e sem largura mínima que force overflow horizontal; um título longo cresce em altura e os demais itens descem.
- `#outline` mantém `overflow-y: auto` (rola internamente quando a lista excede a altura), `overflow-x: hidden`, `min-width: 0`; a árvore/`li`/botões usam `min-width: 0; max-width: 100%; box-sizing: border-box`. Um título sem espaços (ex.: 200 caracteres) quebra dentro do painel; um título com espaços quebra naturalmente.
- O sidebar em si nunca força overflow horizontal no documento nem empurra o conteúdo em largura por causa do texto do título (largura fixa 260px, ou `min(260px, 100vw − 48px)` na faixa pequena).

## Fora de escopo

- Persistir aberto/fechado, destacar título ativo, fechar ao clicar fora, colapsar ramos, editar/arrastar títulos pelo painel, tema manual, mobile-specific gestures.
- Mudar o modo de foco para mostrar fonte só na linha inteira vs unidade atual (mantém a regra atual de unidade ativa com foco).

## Abordagens

1. **CSS + estado de foco via `ViewUpdate.focusChanged`/eventos de foco (escolhida):** grid responsivo em três faixas por `@media`; ícone fixo deslocado com o layout; decorações do live preview consultam o foco do editor; sidebar com quebra de palavra e rolagem própria. Menor mudança sobre o código atual.
2. JS de resize (`ResizeObserver`/matchMedia) para recalcular layout: rejeitado; CSS cobre os três casos sem estado extra.
3. Reestruturar o DOM em grid CSS (`display:grid` em `body` com sidebar/container) : viável, mas o editor/sidebar são `position:fixed` e o layout atual depende de margens; manter margens + media queries é mais simples e preserva o resto. Pode ser adotado se o construtor achar mais limpo, desde que os comportamentos/tolerâncias medidos sejam idênticos.

## Decisões deixadas ao construtor

- Valores exatos de padding/transição do status e offsets internos do sidebar; mecanismo exato de propagação do foco (evento `focus`/`blur` do `contentDOM`, `ViewUpdate.focusChanged` ou facet) contanto que o recálculo ocorra sem mudar o documento e sem perder foco/seleção.
- Breakpoint exato em px: 1340px (larga, `820 + 2*260`) e 768px (pequena, drawer) conforme acima.
