# Editor Markdown — Design

## Intenção e por quê

Um único arquivo `.html` (usado online, CDN liberado) que funciona como folha em branco para escrever markdown com render ao vivo na própria superfície, no estilo "live preview" do Obsidian (opção A: marcadores somem quando o construto renderiza; aparecem na linha/estrutura em edição). A fonte da verdade é sempre o texto markdown: copiar (seleção, Ctrl+A/Ctrl+C ou botão) devolve o markdown exato, e o texto colado de uma issue do GitHub entra sem conversão. O visual deve lembrar o Notepad estilizado, não o Notion: página limpa, tipografia confortável, sem blocos, cartões ou chrome.

## Objetivos

- Um `index.html` único, sem build e sem servidor; dependências JS via CDN (ESM, versões fixas), pois será usado online.
- Markdown é a fonte da verdade; o render nunca reescreve, normaliza ou converte o texto.
- Render ao vivo: construtos completos escondem marcadores e renderizam; linha tocada pelo cursor/seleção mostra a fonte com estilo básico.
- Copiar devolve markdown exato: seleção (Ctrl+C), Ctrl+A/Ctrl+C e botão "Copiar markdown".
- Colar markdown de uma issue funciona como texto puro, sem perda.
- Aparência: Notepad estilizado — uma coluna de prosa, sans de sistema, monospace para código, modo claro/escuro por `prefers-color-scheme`, único controle visível é um botão discreto "Copiar markdown" no canto superior direito.

## Não-objetivos

- Painel duplo, toolbar de formatação, blocos estilo Notion, slash menu, arrastar blocos, auto-continuar listas ao Enter.
- Preview idêntico ao do GitHub; só a sintaxe do texto precisa ser compatível.
- Resolver referências do GitHub (`#123`, `@user`, `:emoji:`, anexos): ficam como texto legível; o GitHub resolve ao colar.
- HTML cru executado/renderizado: fica como texto visível.
- Salvar/abrir arquivos, localStorage, histórico, temas manuais, mobile dedicado.

## Anti-objetivos

- Round-trip markdown→HTML→markdown (no copy ou na edição).
- Reescrever/normalizar o markdown do usuário.
- UI que atrapalhe digitar.

## Restrições

- Navegadores atuais (Chrome/Edge/Firefox); testar servido e via `file://`.
- Sem build step nem bundler: imports ESM direto de CDN dentro do `<script type="module">` inline.

## Abordagens

1. **CodeMirror 6 com live preview (escolhida):** documento = markdown; `Decoration.replace`, `Decoration.mark` e widgets escondem marcadores e renderizam blocos. Copiar já entrega o texto do documento.
2. **contenteditable rico + HTML→markdown no copy:** rejeitada; round-trip perde fidelidade (tabelas, HTML, footnotes, espaços).
3. **Textarea invisível sobre `pre`:** rejeitada; não esconde marcadores com mudança de altura nem renderiza blocos.

## Design

1. **Arquivo e dependências:** `index.html` com `<style>` inline e um `<script type="module">` inline. Packages CodeMirror 6 via esm.sh: `@codemirror/state`, `@codemirror/view`, `@codemirror/commands`, `@codemirror/language`, `@codemirror/lang-markdown` (CommonMark + extensões GFM do Lezer). Sem parser HTML de saída; a árvore Lezer fornece posições para as decorações. Widgets montam DOM com `document.createElement`/`textContent` (sem `innerHTML` com conteúdo do usuário).
2. **Regras de render:** extensão própria com decorações derivadas da árvore Lezer, recalculadas no viewport/mudanças.
   - Unidade de render: cada nó que esconde marcadores (span inline, bloco de linha única, ou nó multi-linha folha como tabela ou bloco de código) renderiza somente se nenhuma seleção intersecta o range dele; caso contrário, mostra a fonte do nó inteiro com estilo básico (heading grande, negrito em `**`, etc.). Um inline que atravessa linhas revela o nó inteiro quando tocado.
   - Ancestrais que não são a unidade não escondem a fonte do filho: código ou tabela dentro de citação/lista revelam só o construto interno; a barra da citação e o bullet continuam renderizados.
   - Inline: marcadores de heading/ênfase/riscado/código escondidos, texto estilizado; link mostra só o texto (sem navegar); imagem vira `<img>` inline com limite de largura; autolink mostra a URL estilizada.
   - Blocos: bullet de lista vira "•" tipográfico (números ficam); task list vira checkbox de widget que alterna `[ ]` ↔ `[x]` na fonte ao clicar, sem mover a seleção (a linha continua renderizada; clicar no texto da linha revela a fonte); blockquote com barra lateral e `>` escondido; código cercado vira bloco monospace com fundo e linguagem como rótulo (sem syntax highlight); `---` vira linha; tabela vira tabela HTML.
   - Células da tabela renderizada renderizam markdown inline (ênfase, riscado, código, link, imagem, autolink) pelo mesmo renderizador inline; HTML cru fica como texto.
   - Construtos multi-linha (tabela, bloco de código): o widget substitui o range inteiro quando renderizado; clicar nele posiciona o cursor dentro do range para revelar a fonte.
   - Sintaxe incompleta ou não reconhecida permanece literal.
   - Footnotes: se a árvore Lezer fornecer posições, renderizar ref sobrescrita + definição estilizada; senão, texto estilizado.
3. **Clipboard:** CM6 nativo copia o texto do documento (decorações não afetam o clipboard). Botão "Copiar markdown" copia `view.state.doc.toString()` com `navigator.clipboard.writeText` e troca o rótulo para "Copiado" por ~1,5s. O documento usa `\n` internamente e a cópia sai com `\n` (CRLF de entrada é normalizado); o GitHub aceita `\n`.
4. **Persistência:** nenhuma; recarregar abre a folha em branco.
5. **Compatibilidade GitHub:** o texto nunca é reescrito pelo editor; a sintaxe digitada/colada é exatamente o que vai para a issue. Referências e extensões não resolvidas localmente ficam legíveis como texto.

## Deixado ao construtor

- Versões exatas dos pacotes e escolha final do CDN.
- Mecânica da extensão CM6 (StateField/ViewPlugin, tratamento de widgets e ranges multi-linha, posicionamento em clique).
- Valores exatos de tipografia, espaçamento e cores.
- Estrutura interna do JS inline.

## Verificação

- Abrir via servidor local e via `file://`; digitar cada construto e conferir render e revelação da fonte na linha em edição.
- Playwright: digitar texto, Ctrl+A/Ctrl+C e botão → clipboard idêntico à fonte; clique em checkbox alterna a fonte sem mover a seleção; colar conteúdo com CRLF vira `\n` na fonte e na cópia.
