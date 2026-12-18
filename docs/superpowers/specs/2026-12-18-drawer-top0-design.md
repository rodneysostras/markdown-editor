# Drawers em altura total desde o topo — Design

## Intenção e por quê

Hoje `#outline` e `#tasks` já têm `top: 0; bottom: 0`, mas o header fixo (`z-index: 30`, fundo opaco) cobre os primeiros 48px deles em layouts `gutter` e `overlay`; na prática o drawer só aparece a partir de y=48 e seu conteúdo começa em y=60. O usuário quer o drawer visivelmente começando em `top: 0` da página, como painel lateral de altura inteira, com o header ocupando apenas o espaço ao lado dos drawers abertos.

## Abordagens

1. **Header sempre entre os drawers (escolhida):** `header#topbar` recebe `margin-left`/`margin-right` iguais às larguras exibidas dos drawers abertos em todos os layouts (não só `push`). O drawer fica totalmente visível de `top: 0` a `bottom: 0`, o header deixa de cobri-lo e os controles continuam fora do drawer. Em larguras estreitas o header entra em modo compacto, ocultando status/contador/cópia conforme o espaço e mantendo o toggle do drawer aberto acessível.
2. **Drawers acima do header (`z-index` maior):** drawer cobriria o header e os toggles ficariam atrás dele, impossibilitando fechar pelo ícone; rejeitada.
3. **Header não fixo/empilhado acima dos drawers no fluxo:** mudaria a geometria do editor e o comportamento de rolagem; rejeitada.

## Comportamento

- `#outline`, `#tasks`, `#outline-resize` e `#tasks-resize` permanecem `top: 0; bottom: 0` (altura total). `#outline` e `#tasks` voltam ao padding vertical normal `12px 10px 16px` (o primeiro item começa perto de y=12, não em 60).
- Header: em `body.outline-open`, `margin-left: min(var(--outline-w, 260px), 100vw - 48px)`; em `body.tasks-open`, `margin-right: min(var(--tasks-w, 260px), 100vw - 48px)` — as mesmas larguras exibidas dos drawers, em qualquer `data-layout` (`gutter`, `push`, `overlay`). Mantém transição de margem 0.18s e desativa durante `body.resizing`. `overflow: hidden` no header para nunca vazar controles.
- `#editor` continua com o comportamento atual (`margin-top: 48px`, margens laterais só em `push`); em `overlay` o drawer sobrepõe o conteúdo do editor, agora de altura total sem header por cima. `z-index` atual permanece (header 30, alças 25, drawers 20), pois não há mais sobreposição horizontal entre header e drawers abertos.
- JS `fitHeader()` (substitui/estende `fitDocCount` chamado por `applyLayout` e `updateDocCount`):
  - `headerWidth = max(0, innerWidth - (outlineOpen ? min(outlineWidth, innerWidth - 48) : 0) - (tasksOpen ? min(tasksWidth, innerWidth - 48) : 0))`.
  - Cálculos vêm do estado do layout (não de `clientWidth` em transição). Medidas intrínsecas: `docCountWidth` medido como hoje; largura da cópia e toggles medidas/cacheadas com elementos visíveis antes de ocultar (não depender de `offsetWidth` de elemento com `display:none`).
  - Modo normal (`headerWidth >= 300`): padding `0 16px 0 12px`, gap 12; `#status` visível (trunca com ellipsis); `#doc-count` visível só se `innerWidth >= minWidth && headerWidth >= minWidth` com `minWidth = 52 + 160 + 8 + docCountWidth + 8 + copyWidth + 8 + tasksToggleWidth + 16`; `#copy` visível se `headerWidth >= 28 + 28 + 12 + 12 + copyWidth + 8 + 28` (padding + toggle + gaps + cópia + toggle).
  - Modo compacto (`headerWidth < 300`): classe `compact` no header; `#status` e `#doc-count` ocultos; padding `0 4px`, gap 4, `#topbar-left` gap 0; `#copy` visível se `headerWidth >= 8 + 28 + 4 + 28 + copyWidth + 8 + 28` (padding compacto + toggle + gap header + cópia + toggle; sem status). Quando `headerWidth >= 68` (`8 + 28 + 4 + 28`), ambos os toggles visíveis. Quando `headerWidth < 68`, mostrar apenas um toggle: `#outline-toggle` se somente o drawer de índice está aberto (`outlineOpen && !tasksOpen`), senão `#tasks-toggle` (cobre só tarefas e ambos abertos); o outro fica `display:none`. Se `headerWidth == 0`, header fica sem controles visíveis (drawers cobrem a largura; Escape fecha).
  - Regras de ocultação por classe/estado CSS (`header.compact`, `header.only-outline-toggle`, `header.only-tasks-toggle`, `#doc-count`, `#copy`, `#status`), sem `!important` desnecessário.

## Testes e aceite

- 1440 `gutter` com índice 260 aberto: header `x≈260` até 1440; drawer/alças `y≈0` até viewport; primeiro item do índice `y` entre 10 e 47; `elementFromPoint(10, 10)` pertence a `#outline` (header não cobre); conteúdo continua centralizado.
- 1440 `gutter` ambos drawers 260 abertos: header `x≈260` até 1180; ambos drawers visíveis de topo a fundo; controles do header dentro de `260..1180`; sem overflow horizontal.
- 760 `overlay` ambos 260 abertos: outline `0..260`, tasks `500..760`, header `260..500` modo compacto; `#status` oculto; `#copy` e ambos toggles visíveis dentro de `260..500`; primeiro item de cada drawer `y` entre 10 e 47; sem overflow horizontal.
- 500 `overlay` só tarefas 452 aberto: header `0..48`; `#copy` e `#outline-toggle` ocultos; `#tasks-toggle` visível dentro de `0..48`; clicar nele fecha tarefas e restaura header em largura total (500) com cópia/controles de volta; sem overflow horizontal.
- Toggle em 760: abrir índice (header 500, normal) e logo em seguida tarefas (header 240): classe/estado compacto aplicado imediatamente pelo estado do layout; após 350ms cópia e toggles dentro do header sem sobreposição.
- Testes existentes de geometria (header, outline, tasks, drawer-resize, doc-count, save-status-table) atualizados para: header deslocado com drawers em gutter/overlay; primeiro item de drawer `>= 10` e `< 48` (não mais `>= 48`); sem perda das intenções de largura/centralização/margens de editor/foco/cópia. `tests/base.spec.js` intocado.

## Não-objetivos

- Não alterar conteúdo markdown, rotas/favoritos, modal, service worker, autosave, foco/preview, file://, PWA.
- Não redesenhar header/drawers além do necessário para o drawer em altura total e controles sem sobreposição.
