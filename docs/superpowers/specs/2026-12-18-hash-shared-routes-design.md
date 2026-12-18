# Hash routing, links compartilhados e botão de compartilhar — Design

## Intenção e por quê

Trocar as rotas de arquivo local de pathname (`/local/<nome>.md`) para hash (`/#/local/<nome>.md`) e adicionar links compartilháveis (`/#/shared/<payload>`), com um botão de avião no header que gera e copia o link do documento atual. O app continua estático, sem build e sem backend: o fragmento não vai para o servidor, então as rotas funcionam em GitHub Pages e em `file://` sem `404.html` para as rotas novas.

## Abordagens

1. **Hash routing + snapshot LZ-string no fragmento (escolhida):** o pathname continua sendo só a base do app; toda a rota vive depois de `#`. Arquivos locais mantêm o handle FSA no IndexedDB sob a rota canônica `local/<nome>`. Documentos compartilhados são um snapshot do markdown comprimido com LZ-string e protegido por checksum. Não exige servidor nem armazenamento novo.
2. **Manter pathname para local e usar query para compartilhado:** manteria `404.html` e roteamento dependente do servidor; rejeitada porque o pedido troca a rota local para hash e a URL compartilhada precisa funcionar sem fallback de servidor.
3. **Backend, paste service ou encurtador:** permitiria documentos arbitrariamente grandes, mas elimina o app estático/standalone e a privacidade de o conteúdo existir só na URL; rejeitada. Acima do limite prático de URL, o fallback é arquivo `.md`.

## Rotas e compatibilidade

- URL canônica local: `<base>/#/local/<encodeURIComponent(nome)>`, com as mesmas regras atuais de nome (`.md`/`.markdown`, sem `/`, `\`, controles, `.` ou `..`).
- URL canônica compartilhada: `<base>/#/shared/<checksum8>-<payload>`.
- `appRouteUrl(route)` passa a montar `new URL("#/" + rota, document.baseURI).href`.
- `<base>` continua sendo a pasta do app antes de `local/`, preservando manifest, ícones, service worker e importações em qualquer profundidade legada.
- Rotas antigas válidas migram para hash com `replaceState` ao carregar:
  - `/local/<nome>.md` via `404.html`, que redireciona para `<base>/#/local/<nome>.md`.
  - `?file=local%2F<nome>.md` lido pelo app e substituído pela URL hash.
- Rotas/query inválidas continuam sem normalização, sem abrir modal e sem alterar o editor.
- Navegação usa `popstate` e `hashchange`, deduplicados por `href` já tratado. `pushState`/`replaceState` do app atualizam esse `href` para não reprocessar eventos.
- Rota local sem handle/arquivo mantém o modal atual e a URL hash. Localizar arquivo com outro nome atualiza a URL hash.

## Codificação e integridade

- LZ-string fixado em `https://esm.sh/lz-string@1.5.0`, import default, como as demais dependências via CDN.
- `textChecksum(text)`: FNV-1a 32-bit sobre as unidades UTF-16 de `text`, formatado em 8 hex minúsculos.
- `sharedRouteForText(text)`: `shared/<checksum>-` + `LZString.compressToEncodedURIComponent(text)`.
- O fragmento é lido cru; nada de `URLSearchParams` ou `decodeURIComponent` no payload, pois `+` e `$` fazem parte do alfabeto URI-safe e `-` pode aparecer dentro do payload. O checksum é sempre os 8 hex antes do primeiro `-`.
- `decodeSharedRoute(route)` valida o formato, descomprime em `try/catch` e só aceita string cujo checksum confira com o texto descomprimido. Link truncado no meio, corrompido ou malformado retorna `null`.
- Link compartilhado inválido limpa o editor e abre o diálogo "Link inválido ou truncado" com botão "Fechar", mantendo a URL. Não abre documento parcial.

## Documento compartilhado

- Abrir link válido carrega o markdown no editor com `fileHandle = null`, `fileName = ""`, `readOnly = true` e status `"Link compartilhado"`.
- É um snapshot editável em memória, como um arquivo solto sem FSA: não há autosave nem URL sincronizada com a digitação; recarregar restaura o snapshot original da URL; clicar Compartilhar de novo gera outro link com o conteúdo atual; Ctrl+S baixa `markdown.md`.
- Abrir rota compartilhada a partir de arquivo local com alterações pendentes continua fazendo flush do arquivo antes de trocar, como qualquer navegação atual.

## Botão de compartilhar e limites

- Novo botão `#share` no `#top-right`, entre `#copy` e `#tasks-toggle`, 28×28, mesmo estilo dos toggles, com SVG inline de avião de papel, `aria-label="Compartilhar"` e `title="Compartilhar"`.
- Clique em HTTP(S): monta `appRouteUrl(sharedRouteForText(markdownAtual))` e compara `url.length` (URL absoluta completa):
  - até 2.000: copia e mostra `"Link copiado"`;
  - acima de 2.000 até 32.000: copia e mostra `"Link copiado · pode falhar em alguns apps"`;
  - acima de 32.000: não toca no clipboard; abre `#share-limit-dialog` com título `"Documento grande demais para link"`, texto `"O link passaria de 32.000 caracteres e pode não abrir em navegadores ou apps de mensagem. Baixe o arquivo .md para compartilhar."`, botões `"Baixar .md"` e `"Cancelar"`. Baixar fecha o diálogo, chama `downloadCurrent(fileName || "markdown.md")` e mostra `"Download iniciado"`.
- Falha de clipboard mostra `"Não foi possível copiar o link"`.
- Em `file://`, não gera link inutilizável: mostra `"Compartilhar link requer abrir o editor por HTTP(S)"` e não chama o clipboard.
- Links acima de 2.000/32.000 são política do app; o navegador aceita mais, mas mensageiros e histórico truncam bem antes.

## Header

- `measureHeaderParts` também mede a largura de `#share` (28 px).
- Em header compacto, `#share` aparece quando cabem toggles + share; `#copy` só aparece quando cabem outline + copy + share + tarefas. Em header mínimo (só um toggle, ex. 48 px), share e copy ficam ocultos. `#doc-count` só aparece quando cabe com share e copy.
- O botão de compartilhar não muda de texto; feedback fica no `#status` via `showWarning`, preservando a largura do header.

## PWA e offline

- `sw.js` sobe `CACHE_NAME` para `"markdown-editor-v3"`; testes PWA passam a usar v3.
- Hash não chega ao servidor; navegação offline do shell já coberta pelo SW. O módulo LZ-string via CDN entra no cache no reload controlado inicial como os imports do CodeMirror.
- Rota local offline continua funcionando via IndexedDB; rota compartilhada offline recarrega o shell e o LZ-string do cache e renderiza o snapshot.

## Não-objetivos

- Backend, upload, encurtador, edição colaborativa ou URL compartilhada sincronizada ao vivo.
- Dividir documento em múltiplos links, QR code ou novo formato de compressão.
- Mudar renderização, autosave local, atalhos existentes ou semântica do modal de arquivo não encontrado.
- Alterar o fluxo de `file://` além de recusar o compartilhamento por link.

## Riscos e limites

- O checksum detecta truncamento/corrupção acidental, não é autenticação; o conteúdo continua sendo markdown não confiável tratado como qualquer arquivo aberto.
- O limite de 32.000 caracteres evita links que já falham em vários canais, mas nenhum limite garante funcionamento universal; o fallback por arquivo é a rota confiável para documentos grandes.
- Os testes usam Edge/Chromium headless; limites de URL de outros navegadores são política externa ao app.
