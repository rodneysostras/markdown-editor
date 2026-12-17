# Preview rico GitHub — Alertas e Mermaid — Design

## Intenção e por quê

Destacar o editor como “Notepad com preview nativo de GitHub Issues”: renderizar ao vivo, na própria superfície, duas extensões GitHub muito usadas em issues técnicas — **alertas** (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) e **diagramas Mermaid** (` ```mermaid `) — mantendo markdown como fonte única, cópia exata e o resto do comportamento intacto.

## Abordagens

1. **Alertas por decoração de linha + widget de título, Mermaid por widget de bloco assíncrono com import dinâmico (escolhida):**
   - Alertas: continua sendo um blockquote normal (então tasks, negrito, código, imagens etc. dentro dele seguem renderizando como hoje); as linhas ganham cores/borda do tipo e a linha do marcador ganha um widget inline com ícone + título, escondendo `>` e `[!TIPO]`. Sem re-renderizar markdown próprio.
   - Mermaid: o widget de bloco cercado detecta `info` mermaid, mostra estado de carregamento e importa `mermaid@13.0.0` de CDN sob demanda (só se houver diagrama); renderiza SVG seguro no contêiner; erro/ausência de rede volta ao bloco de código normal.
2. Renderizar alertas como HTML próprio re-renderizando todo o conteúdo interno: rejeitado; duplicaria o renderizador de markdown e perderia widgets (checkbox, código, tabela).
3. Embutir Mermaid no bundle: aumentaria ~MBs no HTML e carregaria sempre; rejeitado (CDN lazy).
4. Alertas/Mermaid só num painel separado: contra o modo de uma superfície.

## Comportamento — Alertas GitHub

- **Detecção:** apenas `Blockquote` de nível superior (`parent.name === "Document"`; não aninhado em outro blockquote nem em lista, como no GitHub). A primeira linha deve casar `^ {0,3}>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$` (case-insensitive; `>[!NOTE]` e `>  [!NOTE]` valem, ≤3 espaços antes de `>`; exige exatamente um `>`). Além disso, precisa existir conteúdo depois da linha do marcador: pelo menos uma linha subsequente do blockquote (dentro de `node.from..node.to`) que, removendo um prefixo `^ {0,3}>[ \t]?`, tenha texto não vazio. `> [!NOTE]\n>` (sem conteúdo), `[!TIPO] texto na mesma linha`, `[!FOO]`, `>> [!NOTE]` e `- > [!NOTE]` não são alerta — ficam blockquote normal.
- **Tipos/labels (PT):** `NOTE → Nota`, `TIP → Dica`, `IMPORTANT → Importante`, `WARNING → Aviso`, `CAUTION → Cuidado`. Classes `.cm-alert.cm-alert-${note|tip|important|warning|caution}` (minúsculas).
- **Linhas:** todas as linhas do blockquote-alerta recebem decoração de linha (junto com `.cm-blockquote` existente, numa única decoração por linha): `cm-blockquote cm-blockquote-N cm-alert cm-alert-<tipo>`; primeira linha também `cm-alert-header`, última `cm-alert-end`. A borda esquerda do alerta é 4px na cor do tipo (`--alert-color`), padding-left 14px, texto normal (`--fg`, não `--muted`); marca `>` escondida como nos blockquotes normais.
- **Título:** nas linhas renderizadas (fora da unidade ativa), o range do marcador `[!TIPO]` é substituído por um widget inline `<span class="cm-alert-title cm-alert-title-<tipo>">` com um SVG estático 16×16 (`cm-alert-icon`, `aria-hidden="true"`, preenchido com `currentColor`) + o label PT em `textContent`; cor do título `var(--alert-color)`, peso 600, `inline-flex`, gap 6px. Clique no título/linha posiciona o cursor normalmente (`ignoreEvent()` retorna `false`).
- **Unidade ativa (regra existente):** se a seleção/cursor toca a linha do cabeçalho (`touches(firstLine.from, firstLine.to)`), a linha mostra a fonte crua `> [!NOTE]` (não esconde o `>` do cabeçalho nem substitui o marcador; `[!NOTE]` não recebe estilo de link nem sumiço) mantendo as classes de alerta; as demais linhas seguem renderizadas. Com foco fora do conteúdo (`editorFocused=false`), tudo renderiza (título incluso) como as demais unidades.
- **Marcador não vira link:** o parser Lezer lê `[!NOTE]` como nó `Link`; os handlers de link (`decorateLink` etc.) devem ignorar nós dentro do range do marcador (nem `mark` nem `replace` de link).
- **Cores (GitHub-like):** claro: note `#0969da`, tip `#1a7f37`, important `#8250df`, warning `#9a6700`, caution `#cf222e`; escuro: `#4493f8`, `#3fb950`, `#ab7df8`, `#d29922`, `#f85149`. Variáveis no `:root` (`--alert-note`…), sobrescritas em `@media (prefers-color-scheme: dark)`; `.cm-alert-<tipo> { --alert-color: var(--alert-<tipo>); }`.
- O markdown nunca muda; cópia exata; blockquotes normais inalterados (inclusive aninhados e dentro de lista); tarefas/negrito/código dentro do alerta continuam funcionando.

## Comportamento — Mermaid

- **Detecção:** `FencedCode` cujo `CodeInfo` (trim) em minúsculas é exatamente `mermaid` (` ```mermaid `, cercas `~~~` etc. idem). Demais linguagens e blocos sem info ficam como hoje (`pre.cm-code-block`).
- **Carregamento lazy:** constante `MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs"`. `loadMermaid()` faz `import(MERMAID_URL)` uma vez (cache de promessa; em rejeição limpa o cache para permitir nova tentativa). Nunca carrega se não existir bloco mermaid renderizado no documento.
- **Inicialização/render:** `mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: dark ? "dark" : "default" })` com `dark = matchMedia("(prefers-color-scheme: dark)").matches`, antes de renderizar quando o tema atual difere do último inicializado. `const res = await mermaid.render(idÚnico, code); const svg = typeof res === "string" ? res : res.svg;` (`id` único global por chamada, p.ex. `cm-mermaid-1`). Inserir o SVG sem `innerHTML` com conteúdo do usuário: `DOMParser().parseFromString(svg, "image/svg+xml")`, validar que o documento não tem `parsererror` e o elemento raiz é `svg`, e substituir os filhos do contêiner pelo nó importado (`document.importNode(svgEl, true)`). SVG resultante é responsabilidade do Mermaid strict (que sanitiza rótulos).
- **Widget:** no `CodeBlockWidget` (ou widget próprio) quando info for mermaid, o `toDOM` devolve `div.cm-mermaid-block` com placeholder `<span class="cm-mermaid-loading">Mermaid…</span>` e um listener de clique no root que revela a fonte exatamente como o bloco de código atual (`view.posAtDOM(root)` → `view.dispatch({ selection: { anchor: pos + 1 }, scrollIntoView: true })`; `view.focus()`), com `ignoreEvent()` true. Ao concluir o render, substitui o placeholder pelo SVG; se o widget não estiver mais conectado (`!wrap.isConnected`) ou a época (`mermaidEpoch`) tiver mudado, descarta o resultado (sem tocar no DOM).
- **Tema ao vivo:** mudar `prefers-color-scheme` com diagramas na tela re-renderiza os diagramas no tema novo. Mecanismo: `mermaidEpoch` global incrementado no listener de mudança do `matchMedia`; um `StateEffect` (ex.: `refreshPreview`) faz o `livePreview` recalcular; o widget de mermaid inclui `epoch` em `eq` para recriar/DOM e o render usa o tema atual. Sem loop/observers além do listener de mídia.
- **Fallback:** falha de import (rede/CDN), rejeição do `mermaid.render` (sintaxe inválida) ou SVG inválido → `div.cm-mermaid-block.cm-mermaid-fallback` contendo um `pre.cm-code-block` normal gerado pelo mesmo helper do bloco de código (com `.cm-code-lang` `mermaid` e `<code>` com o texto original). Sem `console.error`/exceção não tratada; sem SVG. Clique no fallback revela a fonte pelo mesmo listener do root.
- **Regras existentes preservadas:** enquanto a seleção/cursor toca o bloco cercado (foco no conteúdo), mostra a fonte crua (sem widget); ao sair/desfocar (incluindo foco no índice/tarefas/diálogo/copiar), renderiza o diagrama; clicar no diagrama revela a fonte; copiar/colar/auto-save/Ctrl+S/índice/tarefas/contadores não mudam. Mermaid não altera o markdown.
- **Visual:** `.cm-mermaid-block` usa o mesmo cartão do bloco de código (fundo `--code-bg`, raio 8px, padding 12–14px, margem 8px 0, `overflow-x:auto`, `cursor:pointer`); SVG `max-width:100%; height:auto; display:block; margin:0 auto`; `.cm-mermaid-loading` discreto (cor `--muted`, fonte mono, tamanho ~0.85em); fallback sem cartão duplicado (wrapper transparente, sem padding, contendo o `pre.cm-code-block`).

## Fora de escopo

- Outras extensões GitHub (footnotes, math/KaTeX, referências/mentions, emojis), zoom/pan/edição visual do diagrama, exportar SVG/PNG, configurar tema Mermaid individualmente, plugins externos, alertas dentro de listas/blockquotes aninhados, títulos customizados de alerta, `<details>` etc.
- Persistência ou cache em disco dos SVGs; service worker/offline de Mermaid.

## Decisões deixadas ao construtor

- SVGs dos ícones dos 5 alertas (16×16, `currentColor`, semanticamente distintos), texto/estilo exato do placeholder de carregamento, tons exatos de contraste dentro da paleta dada.
- Estrutura interna exata do helper de render do Mermaid (funções, cache, contador de ids, tratamento de falha parcial), contanto que os comportamentos, segurança (sem innerHTML de conteúdo do usuário), cancelamento por desconexão/época, tema e fallback acima sejam cumpridos.
- Estratégia de testes Mermaid: a maioria com módulo stub via `page.route` no URL do Mermaid (hermética/rápida) + pelo menos um smoke test real com a CDN (flowchart simples).
