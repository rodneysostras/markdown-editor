# Visual GitHub, sintaxe básica GitHub e `doc.html` — Design

> **Superseded em 2026-12-19:** a entrega de `public/doc.html` foi substituída pela rota `#/docs.md` — ver `docs/superpowers/specs/2026-12-19-docs-route-design.md` e `docs/superpowers/plans/2026-12-19-docs-route.md`.

## Intenção e por quê

Aproximar a renderização ao vivo do editor do visual do GitHub e ampliar a sintaxe suportada com os recursos localmente renderizáveis da doc básica do GitHub, mantendo markdown como fonte única, cópia exata e o modelo de uma superfície de edição.

Também entregar `public/doc.html`, uma página estática no estilo da doc do GitHub explicando todos os tipos suportados com exemplos de sintaxe e resultado.

## Objetivos

- Criar uma camada de tokens semânticos `--md-*` com tema base claro e escuro via `prefers-color-scheme`, sem UI de tema, seletor, persistência ou temas extras.
- Estilizar os componentes markdown como GitHub: títulos com linha inferior (`h1`/`h2`), listas com marcadores e hierarquia por profundidade, checklist customizado, blockquotes, alertas, código, tabelas, links, imagens, régua.
- Suportar sintaxe adicional da doc analisada: cores em inline code, emojis `:shortcode:`, menções `@usuario`, referências `#123`, HTML inline seguro (`<sub>`, `<sup>`, `<ins>`, `<br>`), comentários HTML ocultos e notas de rodapé locais.
- Criar `public/doc.html` standalone, sem rede, com navegação lateral, seções, blocos de sintaxe e exemplos renderizados, seguindo a mesma base claro/escuro.
- Manter inalterados: chrome do app (topbar, drawers, diálogos), markdown original, cópia exata, autosave, PWA/single-file, Mermaid, tarefas, índice e contadores.

## Não-objetivos

- Tela de escolha de tema, variantes além de claro/escuro, detecção por atributo `data-theme`.
- Alterar a paleta do chrome do app; tokens atuais (`--bg`, `--fg`, etc.) continuam para o chrome.
- Renderizar HTML arbitrário, atributos HTML, `<picture>`, `<b>`, `<img>` escrito em HTML, `<script>`, `<style>`, etc.
- Reproduzir recursos dependentes do contexto GitHub: reescrita de links relativos, âncoras geradas com ícone de link, autolinks de issues/PRs com título, upload de assets, autolinks externos, desabilitar renderização.
- Mover notas de rodapé para o fim do documento; `doc.html` apenas documenta a adaptação local.
- Adicionar dependências npm.
- Compartilhar tokens entre app e `doc.html` por build multi-página; `doc.html` é estático e espelha o contrato de tokens inline.

## Abordagens consideradas

1. **Estender o renderizador por decorações/widgets + CSS por tokens (escolhida).** Preserva o live preview, tarefas clicáveis, tabelas, Mermaid, navegação e testes existentes; adiciona módulos focados para sintaxes novas.
2. **Renderizar preview com biblioteca GFM (marked/markdown-it + sanitizer).** Renderizaria HTML completo e footnotes mais fiéis, mas quebraria o modelo de uma superfície, os widgets interativos, a arquitetura atual e adicionaria dependências.
3. **Só CSS + `doc.html` sem sintaxes novas.** Menor diff, mas não atende “suporta a sintaxe do GitHub”.

## Contrato de temas

Arquivo novo `src/styles/markdown-tokens.css`, importado em `src/app/app.css` logo após `tokens.css`. Tokens claro em `:root`; escuro em `@media (prefers-color-scheme: dark)`.

Claro:

- `--md-fg: #1f2328`
- `--md-muted: #59636e`
- `--md-border: #d1d9e0`
- `--md-link: #0969da`
- `--md-inline-code-bg: rgba(175, 184, 193, 0.2)`
- `--md-block-bg: #f6f8fa`
- `--md-quote-fg: #59636e`
- `--md-heading-border: #d1d9e0`
- `--md-table-header-bg: #f6f8fa`
- `--md-table-stripe-bg: #f6f8fa`
- `--md-hr: #d1d9e0`
- `--md-checkbox-border: #818b98`
- `--md-checkbox-bg: #ffffff`
- `--md-checkbox-checked-bg: #0969da`
- `--md-checkbox-check: #ffffff`
- `--md-color-swatch-border: rgba(31, 35, 40, 0.15)`
- `--md-alert-note: #0969da`
- `--md-alert-tip: #1a7f37`
- `--md-alert-important: #8250df`
- `--md-alert-warning: #9a6700`
- `--md-alert-caution: #cf222e`

Escuro:

- `--md-fg: #e6edf3`
- `--md-muted: #9198a1`
- `--md-border: #3d444d`
- `--md-link: #4493f8`
- `--md-inline-code-bg: rgba(101, 108, 118, 0.3)`
- `--md-block-bg: #151b23`
- `--md-quote-fg: #9198a1`
- `--md-heading-border: #3d444d`
- `--md-table-header-bg: #151b23`
- `--md-table-stripe-bg: #151b23`
- `--md-hr: #3d444d`
- `--md-checkbox-border: #3d444d`
- `--md-checkbox-bg: transparent`
- `--md-checkbox-checked-bg: #1f6feb`
- `--md-checkbox-check: #ffffff`
- `--md-color-swatch-border: rgba(240, 246, 252, 0.15)`
- `--md-alert-note: #4493f8`
- `--md-alert-tip: #3fb950`
- `--md-alert-important: #ab7df8`
- `--md-alert-warning: #d29922`
- `--md-alert-caution: #f85149`

Regras:

- CSS de componentes markdown usa somente `var(--md-*)` para cores, exceto `currentColor` para ícones herdados e SVG data URI do check.
- `tokens.css` mantém tokens do chrome e troca as definições literais `--alert-*` por aliases para `--md-alert-*` (ex.: `--alert-tip: var(--md-alert-tip)`), preservando `#share.copied` com `rgb(26, 127, 55)` no claro.
- Tema futuro troca apenas o bloco de tokens; nenhum componente muda.

## Comportamento visual

- Scroller: fonte `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif`, `16px`, `line-height: 1.5`.
- Títulos: peso `600`, `line-height: 1.25`; `h1 2em`, `h2 1.5em`, `h3 1.25em`, `h4 1em`, `h5 0.875em`, `h6 0.85em` com cor `--md-muted`. `h1` e `h2` recebem `border-bottom: 1px solid var(--md-heading-border)` e `padding-bottom: 0.3em`; linhas de heading recebem `padding-top: 0.5em` (e `padding-bottom: 0.15em` quando não sobrescrito por h1/h2).
- Texto: `strong 600`; `em` itálico; `del` line-through.
- Links: cor `--md-link`, sem sublinhado em repouso, sublinhado em `:hover`.
- Inline code: fonte mono, `background: var(--md-inline-code-bg)`, raio `6px`, padding `.2em .4em`, `font-size: 85%`.
- Bloco de código/Mermaid: `background: var(--md-block-bg)`, raio `6px`, padding `16px`, fonte mono `85%`, `line-height: 1.45`, overflow horizontal; rótulo de linguagem em `--md-muted`.
- Blockquote: borda esquerda `4px solid var(--md-border)`, padding esquerdo `16px`, cor `--md-quote-fg`; profundidades 2 e 3 com padding `32px` e `48px`.
- Alertas: mantêm classes e títulos atuais; borda `4px` e título com `--alert-color` mapeado para `--md-alert-*`; texto do corpo com `--md-fg`.
- Tabela: células `1px solid var(--md-border)`, padding `6px 13px`, `th` com fundo `--md-table-header-bg` e peso `600`; linhas pares do `tbody` com fundo `--md-table-stripe-bg`; wrapper com overflow horizontal.
- Checklist: `<input type="checkbox" class="cm-task-checkbox">` com `appearance: none`, `16px x 16px`, borda `1px solid var(--md-checkbox-border)`, raio `4px`, fundo `--md-checkbox-bg`; `:checked` com fundo/borda `--md-checkbox-checked-bg` e check branco via SVG data URI; `:focus-visible` com outline `2px solid var(--accent)`. Mantém clique, `aria-label="Tarefa concluída"`, `toBeChecked` e undo.
- Régua: `height: 4px`, fundo `--md-hr`, sem borda, margem vertical `16px`.
- Listas: marcadores `•` (nível 1), `◦` (nível 2), `▪` (nível 3+), recuo visual `0/24/48/72/96/120px` para profundidades 1..6; números ordenados com cor `--md-muted` e `tabular-nums`. Linhas de item recebem `cm-list-item cm-list-depth-N`; a indentação literal é escondida quando o marcador está renderizado e a linha ativa/tocada mostra a fonte crua sem padding duplicado.

## Sintaxes adicionais

### Cores em inline code

- Detecta conteúdo interno exato (sem espaços nas pontas):
  - HEX: `#` + 3, 4, 6 ou 8 dígitos hexadecimais.
  - RGB: `rgb(r, g, b)` com `r/g/b` inteiros `0..255`, espaços opcionais após vírgulas.
  - HSL: `hsl(h, s%, l%)` com `h` `0..360`, `s/l` `0..100`, espaços opcionais após vírgulas.
- Renderiza widget `.cm-inline-code.cm-color-code` com `<span class="cm-color-swatch" aria-hidden="true">` antes do texto original; cor aplicada via `style.backgroundColor` validada.
- Valor inválido ou com espaços nas pontas continua inline code normal, sem swatch.
- Linha/token tocado revela fonte crua (backticks + valor).
- Células de tabela recebem o mesmo swatch via `renderInline`.

### Emojis `:shortcode:`

- Mapa curado `EMOJIS` com pelo menos: `smile 😄`, `grin 😁`, `joy 😂`, `wink 😉`, `heart ❤️`, `+1 👍`, `-1 👎`, `thumbsup 👍`, `thumbsdown 👎`, `tada 🎉`, `rocket 🚀`, `fire 🔥`, `bug 🐛`, `sparkles ✨`, `white_check_mark ✅`, `x ❌`, `warning ⚠️`, `bulb 💡`, `memo 📝`, `book 📖`, `link 🔗`, `lock 🔒`, `unlock 🔓`, `star ⭐`, `eyes 👀`, `clap 👏`, `pray 🙏`, `thinking 🤔`, `sob 😭`, `cry 😢`, `sunglasses 😎`, `coffee ☕`, `pizza 🍕`, `shipit 🐿️`.
- Parser do editor é configurado com extensão que também reconhece shortcodes iniciados por `+`/`-` como nó `Emoji` (ex.: `:+1:`, `:-1:`).
- Nó `Emoji` com shortcode conhecido e não tocado vira `<span class="cm-emoji">glifo</span>`; desconhecido permanece literal; tocado mostra fonte crua.
- Células de tabela renderizam o mesmo glifo via `renderInline`; `:desconhecido:` fica literal.

### Menções e referências

- `@usuario`, `@org/time` (até 39 caracteres no usuário, hífen interno permitido) viram `span.cm-mention`.
- `#123` vira `span.cm-issue-ref`.
- Só em texto normal: não aplica dentro de inline code, code blocks, links, imagens, autolinks, URLs, HTML, comentários nem no marcador de alerta.
- `@` precedido de letra/dígito/underscore (ex.: e-mail `a@b.com`) não vira menção; `#123` seguido de letra/dígito/underscore não vira referência.
- Não são links navegáveis (sem `href`); tocado mostra fonte crua.
- Células de tabela recebem o mesmo destaque para texto normal.

### HTML inline seguro e comentários

- Whitelist exata, case-insensitive, sem atributos:
  - Pares: `<sub>...</sub>`, `<sup>...</sup>`, `<ins>...</ins>` — tags escondidas, conteúdo interno com classe `cm-html-sub` / `cm-html-sup` / `cm-html-ins` (sub/sup com `font-size: .75em` e alinhamento vertical; ins sublinhado).
  - Quebra: `<br>`, `<br/>`, `<br />` — substituído por elemento `<br>`.
- Par sem fechamento, tag fora da whitelist ou com atributos permanece literal.
- `<script>`, `<img ...>`, `<b>` e demais HTML do usuário nunca são injetados como elementos; nunca usar `innerHTML` com conteúdo do usuário.
- Comentário inline `<!-- ... -->` (`Comment`) e bloco `<!-- ... -->` (`CommentBlock`): escondidos quando não tocados; bloco usa linhas com classe `cm-comment-hidden` (`display: none`) e conteúdo substituído; tocado revela fonte crua. Comentário dentro de código segue literal do bloco de código.
- Células de tabela: whitelist e `<br>` são renderizados como elementos nativos (`sub`, `sup`, `ins`, `br`); tags fora da whitelist continuam texto literal, preservando o teste existente de `<b>`/`<img>`.

### Notas de rodapé (adaptação local)

- Referência `[^rotulo]`: quando não tocada, substituída por `<sup class="cm-footnote-ref">rotulo</sup>`.
- Definição em início de linha `^ {0,3}\[\^rotulo\]:[ \t]*`: linha recebe `cm-footnote-def` (borda esquerda e padding como bloco de nota); marcador é substituído por `<span class="cm-footnote-label">rotulo.</span>`; conteúdo restante continua renderizando inline normalmente (negrito, código, etc.).
- A definição permanece no local do fonte; não é movida para o fim do documento. `doc.html` explica essa diferença em relação ao GitHub.
- Tocado revela fonte crua; cópia permanece exata; `[^...]` dentro de código/blocos/link comum não é transformado.
- Célula de tabela com `[^rotulo]` (Link sem URL cujo label começa com `^`) renderiza `<sup class="cm-footnote-ref">rotulo</sup>`.

### Escapes e quebras de linha

- Escapes do parser CommonMark continuam funcionando; nenhuma sintaxe nova transforma texto escapado.
- Quebras por dois espaços, `\` no fim da linha e `<br>` continuam suportadas na renderização conforme o parser/whitelist; `doc.html` documenta as três formas.

## Arquitetura de arquivos

- `src/styles/markdown-tokens.css` (novo): tokens `--md-*` claro/escuro.
- `src/styles/tokens.css`: aliases `--alert-*` para tokens markdown.
- `src/app/app.css`: imports de `markdown-tokens.css`, `markdown-lists.css`.
- `src/domains/editor/editor.css`: tipografia, títulos, inline, links, imagens, swatch, emoji, menção/ref, footnotes, HTML inline.
- `src/domains/editor/editor-blocks.css`: blockquotes/alertas, código, Mermaid, tabelas, régua.
- `src/domains/editor/markdown-lists.css` (novo): bullets/números por profundidade e checkbox customizado.
- `src/domains/editor/color.js` (novo): `colorFromCode(text) -> cssColor|null`.
- `src/domains/editor/emojis.js` (novo): `EMOJIS`, `emojiFor(shortcode) -> glyph|null`, `emojiExtension`.
- `src/domains/editor/markdown-language.js` (novo): `githubMarkdown` e `githubParser` configurados com `emojiExtension`.
- `src/domains/editor/github-widgets.js` (novo): `ColorCodeWidget`, `EmojiWidget`, `FootnoteRefWidget`, `FootnoteLabelWidget`, `BrWidget`.
- `src/domains/editor/github-text.js` (novo): `decorateGithubText(ctx, tree)` para menções, refs e footnotes.
- `src/domains/editor/decoration-github.js` (novo): handlers de árvore para `Emoji`, `HTMLTag`, `Comment`, `CommentBlock`.
- `src/domains/editor/decoration-rules.js`: mescla handlers GitHub.
- `src/domains/editor/decorations.js`: chama `decorateGithubText` no fim de `buildDecorations`.
- `src/domains/editor/decoration-block.js`: profundidade de listas e classes de linha.
- `src/domains/editor/decoration-inline.js`: cor em inline code.
- `src/domains/editor/inline-widgets.js`: `BulletWidget(depth)`.
- `src/domains/editor/inline-render.js` (novo): move `renderInline` de `markdown.js` e adiciona sintaxes GitHub para tabelas.
- `src/domains/editor/markdown.js`: mantém utilitários de tabela.
- `src/domains/editor/table-widget.js`: importa `renderInline` de `inline-render.js`.
- `src/domains/editor/editor.js`: usa `githubMarkdown` para habilitar extensão de emoji.
- `public/doc.html` (novo): guia estático standalone.

## Limitações documentadas em `doc.html`

- Recursos contextuais do GitHub não reproduzidos: reescrita de links relativos, âncoras automáticas com ícone, autolinks de issue/PR com título, upload de assets, autolinks externos, desabilitar renderização.
- HTML fora da whitelist permanece literal; `<picture>` não é suportado.
- Emojis suportam um subconjunto curado de shortcodes; desconhecidos ficam literais.
- Notas de rodapé ficam no local da definição, não no rodapé do documento.
- Links/refs/menções são destaque visual, não navegação.

## Estratégia de verificação

- E2E Playwright sobre `dist/index.html` e `dist/doc.html`; `npm run build` antes dos testes.
- Neste ambiente Windows, o canal `msedge` falha com `EACCES`; execução usa Chromium com `--config="C:\Users\rodney\AppData\Local\Temp\opencode\pw-chromium.config.js"` (baseline: 194/194 passando).
- `npx biome ci .` obrigatório (limites: arquivo ≤200 linhas, função ≤50 linhas).
- Testes de regressão existentes devem continuar passando; testes de alerta atualizados para tokens `--md-*`.
