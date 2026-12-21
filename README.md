# Markdown Editor

Um editor markdown para quem vive de markdown e não quer abrir uma aplicação inteira ou navegar por painéis só para escrever.

A maioria dos editores aposta em visão dupla — texto de um lado, preview do outro — ou esconde o editor atrás de uma interface pesada. Aqui a página é a própria superfície de edição: o markdown renderiza ao vivo enquanto você escreve, na mesma área, sem painel separado e sem alternar modos.

Pensado para issue descriptions, documentação e notas no GitHub, onde o que você escreve é exatamente o que precisa ser colado.

## Funcionalidades

- **Preview ao vivo na própria página** — títulos, negrito, itálico, riscado, links, imagens, listas, citações, código e tabelas renderizam enquanto você escreve. A linha em edição mostra a fonte com estilo.
- **Sintaxe GitHub** — alertas (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), checklists e tabelas com alinhamento.
- **Diagramas Mermaid** — blocos ` ```mermaid ` viram diagramas renderizados, com tema claro/escuro e fallback para código se a renderização falhar.
- **Tarefas** — drawer lateral com a árvore de tarefas agrupada por seções; marque e desmarque direto no painel.
- **Índice** — outline dos títulos com navegação por clique, em drawer lateral redimensionável.
- **Copiar markdown** — botão (ou seleção normal) copia o markdown exato, sem conversão.
- **Abrir e salvar arquivos** — arraste um `.md` para a página; as alterações são gravadas automaticamente no arquivo original (File System Access API).
- **Atalho Ctrl+S** — salvamento manual com status de gravação visível.
- **Contador de linhas e caracteres** — atualizado em tempo real.
- **Tema claro/escuro** — segue a preferência do sistema.
- **PWA offline** — instalável como app em janela própria e funcional offline depois do primeiro acesso.
- **Build single-file com PWA** — o build Vite gera um único `dist/index.html` com CSS e JavaScript inline, além do service worker e manifest da PWA; o resultado funciona aberto direto do disco ou publicado em qualquer host estático.

## Uso embutido

O editor pode ser montado em qualquer página, sem o boot standalone. Imports disponíveis:

```js
import { mountMarkdownEditor } from "markdown-editor/app";
import { assertPersistence } from "markdown-editor/storage";
import { localPersistence } from "markdown-editor/storage/local";
```

Monte em um container com altura definida (o editor ocupa 100% da largura e da altura do container):

```html
<div id="editor" style="height: 480px; width: 800px"></div>
```

```js
const editor = mountMarkdownEditor(document.getElementById("editor"), {
  persistence: assertPersistence(myPersistence), // opcional; padrão: localPersistence
  shareLinks: false, // opcional; padrão: false
});
```

### Contrato de persistência

Objeto com cinco métodos assíncronos, validado por `assertPersistence` (exportado de `markdown-editor/storage`):

- `open(id) => Promise<Document|null>`
- `create({ name?, text? }) => Promise<Document|null>`
- `save(doc, text) => Promise<boolean>`
- `remove(id) => Promise<boolean>`
- `importLocalFile({ file?, handle?, preferredId? }) => Promise<{ document, reason }>`

`Document` é `{ id: string|null, name: string, text: string, readOnly: boolean }`. `importLocalFile` retorna `{ document: Document|null, reason: "permission"|"read"|null }`. `localPersistence` é a implementação padrão baseada em File System Access API (arquivos `.md`).

### Eventos

`editor.on(event, handler)` devolve uma função para cancelar a inscrição:

- `document-change` — `{ text }` a cada edição.
- `document-open` — `{ document: { id, name, readOnly } }` ao abrir, criar ou importar.
- `save-status` — `{ status: "saving"|"saved"|"failed"|"readonly", name }`.

### Controller

- `destroy()` — remove o DOM injetado, cancela timers, limpa listeners e permite remontar.
- `on(event, handler)` — assina eventos; retorna função de cancelamento.
- `getText()` — texto atual do documento.
- `getDocument()` — `{ id, name, readOnly }` do documento atual.
- `open(id)` — abre via persistência; resolve `true` se o documento existir.
- `create(input)` — cria via persistência e retorna o `Document` (ou `null`).
- `importFile(source)` — importa via `persistence.importLocalFile(source)` e retorna `{ document, reason }`. Rejeições de `open`, `create` e `importLocalFile` propagam pela Promise do controller; em `save`, falha de gravação mantém o texto e emite `save-status` `failed`.
- `save()` — salva agora (Ctrl+S); em documento somente leitura, baixa o `.md`.
- `flush()` — aguarda gravações pendentes e resolve `true` se estiver salvo.

### Slot e isolamento

- `[data-editor-slot="topbar"]` fica disponível dentro do editor para ações do host; o slot vazio não ocupa espaço.
- O modo mounted não altera URL/hash, não registra service worker nem injeta `<base>`; isso fica no boot standalone.
- O botão de compartilhar fica oculto a menos que `shareLinks: true` seja passado.
- Uma instância por página: uma segunda chamada lança `Markdown editor already mounted`; chame `destroy()` antes de remontar.

## Desenvolvimento

Requisitos: Node.js 24+ e npm. Os testes E2E usam Microsoft Edge (`channel: "msedge"`); se não estiver instalado, rode `npx playwright install msedge`.

```bash
npm install
npm run dev       # servidor de desenvolvimento
npm run build     # gera dist/ (single-file + PWA)
npm run preview   # serve dist/ localmente
npm run test:e2e  # suíte Playwright (exige npm run build antes; usa dist/)
npm run check     # Biome + build + testes E2E
```

## Deploy

O workflow `.github/workflows/deploy.yml` roda `npm ci` e `npm run build` em pushes para `master`, depois publica o conteúdo de `dist/` no GitHub Pages usando GitHub Actions. Os testes de qualidade (`npm run check`) são executados localmente, não no CI.

No GitHub, configure **Settings → Pages → Build and deployment → Source** como **GitHub Actions**.

## Como foi feito

A arquitetura, as decisões de produto e os critérios de qualidade foram definidos por um arquiteto de software. A implementação, os testes e a evolução do código foram conduzidos em ciclos rápidos de especificação e validação com apoio de IA.

O resultado é um editor enxuto, fiel ao markdown e focado em uma única coisa: escrever.
