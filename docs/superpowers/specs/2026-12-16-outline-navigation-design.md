# Índice lateral de títulos (estilo Word) — Design

## Intenção e por quê

Ter um painel de navegação à esquerda, como o do MS Word: sempre oculto por padrão, aberto por um ícone no topo esquerdo, mostrando os títulos do documento em árvore hierárquica; clicar num item leva a view até a seção. O editor continua sendo um único `index.html` Notepad-estilizado, sem toolbar.

## Abordagens

1. **Painel que empurra o conteúdo, extraído da árvore Lezer (escolhida):** um `<nav>` à esquerda (~260px) ocupa espaço real no layout; abrir reserva 260px e a área do editor vira o restante da janela, com a coluna de texto sempre centralizada nela. Os títulos vêm da mesma árvore de sintaxe do live preview (`ATXHeading1..6`), atualizada a cada mudança do documento.
2. Painel sobreposto (gaveta por cima do texto): rejeitado pelo usuário; não deve cobrir o conteúdo.
3. Índice em `<details>` dentro do documento: alteraria o markdown/fonte; rejeitado.

## Comportamento

- **Ícone:** botão fixo no topo esquerdo (`#outline-toggle`), nome acessível "Índice", `aria-expanded`, `aria-controls="outline"`, ícone de lista estático. O status do arquivo sai para a direita do ícone (`left` maior).
- **Painel:** `<nav id="outline" aria-label="Índice">` à esquerda, fundo/tinta do tema Notepad, borda direita discreta, largura 260px, altura da janela, rolagem própria se a lista for longa. Oculto por padrão: sem `.open`, `transform: translateX(-100%)`, `visibility: hidden`, `inert`, `aria-hidden="true"`. Aberto: `.open`, `visibility: visible`, sem `inert`, `aria-hidden="false"`. Transição curta (~0,18 s).
- **Layout que empurra e centraliza:** o painel aberto ocupa 260px no fluxo à esquerda; a área do editor passa a ser a largura da janela menos 260px (`#editor` com `margin-left: 260px`, animado ~0,18 s; fechado `margin-left: 0`). A coluna `.cm-content` continua centralizada na área do editor com largura máxima 820px: em janela larga a coluna mantém os 820px (só desloca junto, sem encolher — o painel não interfere na largura); em janela estreita, sem espaço sobrando, a coluna encolhe dividindo o espaço com o painel. O painel nunca sobrepõe o texto. Os controles fixos (`#outline-toggle`, `#status`, `#copy`) permanecem no lugar.
- **Abrir/fechar:** clique no ícone alterna. `Escape` fecha quando o painel está aberto (sem interferir no diálogo de conteúdo não salvo). Clicar num item **não** fecha o painel. Não persiste aberto entre recargas; não fecha ao clicar fora.
- **Árvore:** títulos ATX (`#`..`######`) do documento, na ordem; Setext (`===`/`---`) e conteúdo dentro de cercas de código ficam fora (o parser não gera `ATXHeading` ali). Cada título aninha no ancestral mais próximo de nível menor; título que pula nível (H1→H3) vira filho do H1; novo título de nível igual ou menor fecha os anteriores (`<ul class="outline-tree">`, `<li>`, `<button class="outline-item" data-pos="<node.from>">`). Itens sem texto (ex.: `## `) são ignorados.
- **Rótulo limpo:** texto do título sem `#` inicial/final e sem marcadores inline: negrito/itálico/riscado, crases, `[texto](url)`/`[texto][ref]` viram só o texto, `![alt](url)` vira só o alt, autolink mostra a URL. Texto normalizado (espaços colapsados, trim). Sem `innerHTML` com conteúdo do documento — só `textContent`.
- **Vazio:** sem títulos, o painel mostra `<p class="outline-empty">Sem títulos</p>`; o ícone continua disponível.
- **Atualização ao vivo:** o índice recalcula ao digitar, colar, desfazer/refazer e ao abrir arquivo por drop (`view.setState`), mantendo o painel aberto/fechado como estava.
- **Clique num item (ruling):** apenas rola a view até o título, com o título no topo da área de edição (`EditorView.scrollIntoView(pos, {y: "start"})`), mantendo o cursor/seleção de edição onde estavam (o título continua renderizado, sem mostrar `#`); o foco volta ao editor para continuar digitando do cursor antigo. O painel continua aberto. (Opção B, mover o cursor, não foi escolhida; seria trocar o efeito por seleção no título.)
- **Viewport de rolagem:** o editor passa a ocupar exatamente a altura da janela (`.cm-editor { height: 100vh; }`, corpo sem rolagem própria), de modo que `.cm-scroller` é quem rola e `scrollIntoView` funciona de forma consistente.

## Fora de escopo

- Destaque do título ativo/seção atual, fixar painel (comportamento em que a coluna de texto não se desloca em tela larga), lembrar aberto/fechado, fechar ao clicar fora, redimensionar largura, colapsar ramos, mover títulos pelo painel, títulos Setext no índice, Word/documento sem JS.
- Alterar o markdown por qualquer ação do índice.

## Decisões deixadas ao construtor

Valores exatos de sombra/espaçamento/tamanho de fonte do painel, SVG do ícone (estático, autoral), micro-ajustes visuais dentro das variáveis CSS existentes.
