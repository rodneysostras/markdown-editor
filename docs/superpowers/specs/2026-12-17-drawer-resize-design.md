# Drawers redimensionáveis (Índice e Tarefas) — Design

## Intenção e por quê

Os dois drawers laterais têm largura fixa de 260px, o que faz títulos/tasks longos quebrarem em muitas linhas. O usuário poderá arrastar a borda interna de cada drawer para alargá-lo até 520px (o dobro), com textos respirando melhor. Continua um único `index.html`, sem perda de comportamento existente.

## Abordagens

1. **Variáveis CSS + alça de arraste + layout dinâmico em JS (escolhida):** `--outline-w`/`--tasks-w` alimentam larguras, ícones, topo direito, status, margens e alças; Pointer Events na alça redimensionam com o dedo/mouse; um `applyLayout()` calcula as faixas (calha / empurrão / sobreposto) e o re-clamp a cada arraste, abertura, fechamento e resize.
2. CSS puro com `@media` fixos: não acompanha larguras arbitrárias (breakpoints mudam com a largura arrastada) e voltaria a desalinhar ícones/margens.
3. Grid fixo de 3 colunas sempre empurrando: perde o “em tela larga o conteúdo fica centralizado na janela sem deslocar” já acordado. Rejeitado.

## Comportamento

### Larguras e alças
- Cada drawer tem largura própria (independente), em px inteiros, 260–520 (`MIN=260`, `MAX=520`). Padrão 260. Sem persistência entre recargas (reabrir mantém a largura da sessão; recarregar volta a 260).
- Alça fixa na borda interna de cada drawer, fora do `<nav transformado>`: `<div id="outline-resize" class="drawer-resize" role="separator" aria-orientation="vertical" aria-label="Redimensionar índice" aria-controls="outline" aria-valuemin="260" aria-valuemax="520" aria-valuenow="260" tabindex="-1" hidden>` e `#tasks-resize` análoga (“Redimensionar tarefas”, `aria-controls="tasks"`). Visível e focável (tabindex 0) só com o drawer aberto; fechado fica `hidden`/tabindex -1. Área de toque 12px centrada na borda (metade dentro do drawer, metade no conteúdo), `cursor: col-resize`, `touch-action: none`, z-index 25 (acima do drawer 20, abaixo dos toggles 30). Indicador visual discreto: linha de 2px no centro, transparente; aparece no hover/foco/arraste com `var(--accent)` (opacidade ~0.6); foco visível com contorno de 2px.
- **Arraste (Pointer Events):** pointerdown (botão primário) captura o ponteiro (`setPointerCapture`), marca `body.resizing` (cursor global col-resize, `user-select: none`, desliga transições de largura/margens/`left`/`right` durante o arraste para acompanhar sem atraso) e a alça `.active`. No pointermove: `novo = larguraInicial + delta` (Índice: delta = `clientX - startX`; Tarefas: delta = `startX - clientX`), arredondado, limitado a [260, `maxPermitido`]. pointerup/pointercancel encerram e removem classes (encerrar sem arrastar só foca a alça; não altera nada). Duplo clique na alça reseta aquele drawer para 260px (o outro não muda; cabe sempre).
- **Teclado (acessibilidade):** com a alça focada, ArrowRight/ArrowLeft no Índice aumentam/diminuem 16px; nas Tarefas ArrowLeft aumenta (cresce para a esquerda) e ArrowRight diminui. Mesmos limites do arraste; `preventDefault`; `aria-valuenow` sempre atualizado.
- **Em tela pequena (sobreposta):** a largura exibida é `min(larguraArmazenada, 100vw − 48px)` para o ícone continuar fora; arrastar numa janela pequena inicia da largura exibida e limita até `min(520, larguraDaJanela − 48)`; ao crescer a janela a largura armazenada (até 520) volta a aparecer. O ícone fica sempre em `left: larguraExibida + 12` (Índice) ou `right: larguraExibida + 12` (Tarefas); o status aberto em `left: larguraExibida + 52`; tudo via CSS `calc(min(var(--*-w, 260px), 100vw - 48px) + ...)`.

### Layout dinâmico (substitui os `@media` de largura/margem)
- `body[data-layout]` = `overlay` | `gutter` | `push`, recalculado por `applyLayout()` na carga, em `setOutlineOpen`/`setTasksOpen`, no `resize` da janela, no arraste e nas teclas/duplo clique. Sem `localStorage`.
- **Sobreposto (`overlay`):** `window.innerWidth <= 768`. Editor `margin-left/right: 0`; conteúdo inalterado; drawers sobrepostos (largura exibida acima).
- **Calha (`gutter`):** `>768px` e, quando há drawer(s) aberto(s), `(janela − 820) / 2 >= maior largura entre os drawers abertos`. Editor sem margens; conteúdo 820px centralizado na janela; cada drawer aberto ocupa a calha do seu lado sem deslocar o conteúdo. Sem drawers abertos também `gutter` (irrelevante).
- **Empurrão (`push`):** `>768px` e não cabe na calha. Margens do editor iguais às larguras dos drawers abertos (`margin-left: var(--outline-w)` se Índice aberto, `margin-right: var(--tasks-w)` se Tarefas aberto); conteúdo centralizado (máx. 820) e encolhido no espaço restante. Sem sobreposição.
- **Opção A — piso de conteúdo:** em `>768px`, com os dois drawers abertos, a soma das larguras nunca passa de `janela − 240` (largura mínima do editor = 240px; os mínimos 260+260 cabem já que janela ≥ 769). Prioridade:
  - Ao arrastar/teclar um drawer, ele tem prioridade: seu máximo é `min(520, janela − 240 − 260 se o outro estiver aberto)`; se ainda assim a soma exceder `janela − 240`, o **outro** drawer é reduzido (até 260). Assim o drawer arrastado cresce e o outro encolhe, nunca sobrepõe.
  - Sem prioridade (resize da janela, abrir drawer), o excedente é cortado primeiro do Índice e depois das Tarefas, cada um até 260. A largura cortada é atualizada no estado (não volta sozinha ao crescer a janela; crescer só reabre espaço para novos arrastes).
  - Em `overlay` não há soma com o conteúdo (drawers sobrepostos); os valores armazenados (260–520) são preservados e apenas a exibição é limitada a `100vw−48px`; ao voltar para `>768`, aplica-se de novo o limite de soma.
- **Thresholds dinâmicos:** com larguras variáveis, os antigos breakpoints fixos (1340/769/768) deixam de valer para 769–1339; só `<=768` continua fixo (`overlay`). Ex.: janela 1440 com Índice em 260 → `gutter` (calha 310 ≥260, conteúdo centro 720); arrastar o Índice para 520 → `push` (margem esquerda 520, editor 520..1440, conteúdo 820 em x=570..1390); janela 1900 → calha 540 ≥520 → `gutter` de novo (conteúdo centro 950, drawer 0..520).
- O `#copy`/`#tasks-toggle` (`#top-right`), `#outline-toggle` e `#status` acompanham as variáveis; `#editor` mantém transições de 0.18s (desligadas só durante `body.resizing`). Transições de width dos drawers não são animadas (largura muda imediatamente), análogo ao arraste nativo.
- Sem rolagem horizontal da página em nenhum estado/largura (`scrollWidth <= innerWidth`).

### Preservação do comportamento atual
- Com as larguras padrão (260/260), a geometria de todos os cenários atuais deve ficar idêntica: janela 1440 (qualquer combinação) → `gutter`, coluna 820 centro 720; 1000 só índice → `push` editor 260..1000 coluna 740 centro 630; 1000 só tarefas → editor 0..740 coluna 740 centro 370; 1000 ambos → editor 260..740 coluna 480 centro 500; 760 → `overlay`, editor margens 0, coluna 760 centro 380; `#status`/ícones/`#top-right` mesmos pixels. Os 118 testes existentes devem continuar passando sem alteração de expectativas nem enfraquecimento; só o CSS/JS de layout muda (e, se algum teste inspecionar regras fixas, o teste deve ser preservado em intenção — evitar editar testes existentes salvo necessidade real, reportando).
- O resto (índice, tarefas, toque no markdown, preview, cópia, drop, auto-save, Ctrl+S, Escape, foco) não muda.

## Fora de escopo

- Persistir larguras (localStorage), arrastar para recolher/fechar (snap), redimensionar em telas de toque com gestos customizados além de Pointer Events, largura compartilhada entre os drawers, mudar o conteúdo/rótulos dos drawers, alterar o breakpoint de 768px, sincronizar larguras entre abas.

## Decisões deixadas ao construtor

- Micro-visual da alça (gradiente/opacidade da linha, foco), easing/valores exatos dentro do especificado e organização interna do código de resize/layout (funções/constantes).
- Mecânica exata de captura de ponteiro e do listener de resize, desde que os comportamentos, prioridades e limites acima e os testes passem.
