# URL local por arquivo e header fixo — Design

## Intenção e por quê

Permitir favoritar um `.md` no navegador quando o editor é servido estaticamente (GitHub Pages), como o draw.io faz com arquivos locais: abrir o favorito reabre o arquivo vinculado no PC, editável com auto-save, e a URL acompanha o arquivo aberto sem recarregar. Também corrigir o topo em telas pequenas, onde nome/status e controles fixos se sobrepõem.

## Abordagens

1. **Handle FSA em IndexedDB indexado por rota `local/<nome>.md` + redirect de 404 no Pages (escolhida):** ao abrir um arquivo com FSA (drop ou seletor), guardar o `FileSystemFileHandle` no IndexedDB sob o caminho da URL e atualizar a URL com `history.pushState` para `local/<nome>.md` relativo à base do app. Ao carregar essa rota, procurar o handle salvo e reabrir com auto-save. Para o Pages estático, um `404.html` na raiz redireciona para a base com `?file=local/...` e o app normaliza a URL; o SW também responde navegações de rota local com o shell em cache. Se o handle não existir/arquivo sumir/permissão falhar, mostrar modal com "Localizar arquivo" (abre seletor para vincular) e "Cancelar".
2. **Query string `?file=<nome>`:** mais simples, sem 404/SW, mas o usuário pediu explicitamente um path real (`/local/name-file-markdown.md`) e favorito amigável; rejeitada.
3. **Helper local/servidor:** URLs reais em qualquer navegador, mas exige rodar processo local e API de escrita; rejeitada (app estático no GitHub Pages).

## Comportamento

- Rota reconhecida: `<base>/local/<nome>.md` ou `.markdown` (nome já codificado; aceitar apenas um segmento, sem `..`, barras extras ou caracteres de controle). Fora de rota local, a URL não muda.
- Abrir arquivo com FSA (drop com `getAsFileSystemHandle` ou "Localizar arquivo"): salvar handle no IndexedDB associado ao caminho `local/<nome>`; se o caminho já pertencer a outro handle, sufixar `-2`, `-3`… antes da extensão. Atualizar a URL via `pushState` para a rota final sem recarregar. Trocar de arquivo empilha histórico; voltar/avançar (`popstate`) reabre o arquivo da rota (ou limpa o vínculo e mostra o editor vazio quando a rota não tem handle).
- Abrir por favorito/rota: ler handle pelo caminho; pedir `readwrite` se necessário; carregar texto e auto-save. Falha em qualquer etapa (sem handle salvo, `getFile` falha, permissão negada, IndexedDB indisponível) → modal "Arquivo não encontrado" com "Localizar arquivo" e "Cancelar". "Localizar arquivo" usa `showOpenFilePicker` (tipos `.md`/`.markdown`); se aceitar, vincula o handle ao caminho da rota (se o nome for outro, atualiza a URL) e abre com FSA; se cancelar, permanece na modal ou fecha e mantém o editor vazio. Se `showOpenFilePicker` não existir, o botão avisa que não é suportado.
- Fallback sem FSA (drop) continua somente leitura, sem persistir na URL/handle.
- `404.html` na raiz (para GitHub Pages) redireciona para `./?file=<pathname sem base>` (substituindo a localização) e o app, ao carregar `?file=local/...`, faz `replaceState` para a URL limpa na base. O `<base>` do documento é fixado na base do app antes de recursos relativos para manifest/ícones/SW funcionarem em URL profunda; navegação do SW para `local/*` offline responde `index.html` do cache.
- Modal e diálogo de não salvo são `dialog`; Escape fecha modal sem permissão de sair da página. Sem mudança no fluxo de conteúdo não salvo.

## Header fixo

- Criar `header#topbar` fixo no topo (altura 48px, fundo `--bg`, sem `border-bottom`, z-index acima do editor e dos drawers), com duas zonas flex: esquerda `[índice] [nome · estado]` e direita `[contador] [Copiar markdown] [tarefas]`. Quando o drawer empurra o layout (`body[data-layout="push"]`), o header também é deslocado pelas mesmas margens do editor (`margin-left: var(--outline-w)` e/ou `margin-right: var(--tasks-w)`) para não cobrir o drawer; em calha/overlay permanece ocupando a largura toda.
- `#status` deixa de ser camada fixed própria e passa a viver na zona esquerda com `min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap`; manter os textos/status existentes e os IDs atuais (`#status`, `#copy`, `#top-right`, `#outline-toggle`, `#tasks-toggle`) para não quebrar comportamento/testes de conteúdo. `#top-right` passa a ser a zona direita flex (sem `position:fixed`), com `right`/posicionamento não mais controlados por `body.tasks-open`; os toggles ficam no header e não precisam mais acompanhar a largura do drawer (mantêm IDs e aria atuais).
- Editor começa abaixo do header (`#editor` deslocado em `var(--topbar-h)`), mas os drawers e alças de resize continuam em altura total desde o topo da janela: `#outline`, `#tasks`, `#outline-resize` e `#tasks-resize` usam `top: 0` e `bottom: 0`. Em calha/overlay o header fica por cima (`z-index` maior) e os drawers ganham `padding-top: calc(var(--topbar-h) + 12px)` para o primeiro item não ficar sob o header; em `push` o header é deslocado junto com o editor. A altura do header vem de `--topbar-h: 48px`.
- Em telas pequenas, o contador some quando não cabe (reavaliar `fitDocCount` baseado na largura restante entre zonas, sem cálculo por offsets de toggles) e a zona esquerda trunca o status com ellipsis, sem overflow horizontal; `#copy` e `#tasks-toggle` permanecem visíveis e clicáveis enquanto couberem, com `flex-wrap: nowrap` e shrink apropriado.
- Ajustar CSS/JS de layout para que o conteúdo do editor comece abaixo do header; drawers mantêm `y=0` e seu primeiro item começa abaixo de 48px; testes existentes de alinhamento vertical com toggles devem ser preservados em geometria (status centralizado na altura do header, toggles alinhados a ele). Header não tem linha/borda inferior visível.

## Não-objetivos

- Não suportar Firefox/Safari para persistência de handle; não criar backend; não mudar render/preview/cópia/atalhos; não renomear IDs públicos usados pelos testes existentes; não adicionar histórico de múltiplos arquivos além do push/popstate.

## Decisões deixadas ao construtor

- Formato exato do registro no IndexedDB (store/version/keys), detalhes do preflight de `404.html` e redirecionamento, estratégia exata de codificação do caminho e da base (`<base>` dinâmico vs cálculo de `document.baseURI`). Preferir o menor código que atenda aos comportamentos acima e aos testes do plano.
