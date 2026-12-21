# Editor embutível e persistência plugável — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar o boot standalone de uma API `mountMarkdownEditor`, extrair persistência para um contrato plugável, escopar DOM/CSS ao container e expor exports `./app`, `./storage`, `./storage/local`, preservando app standalone + PWA e toda a suíte E2E.

**Architecture:** `mountMarkdownEditor(container, options)` injeta o template em `src/app/template.js`, configura uma raiz DOM (`.md-editor`), inicializa os domínios existentes e retorna controller com `destroy`/`on`/operações de documento. Persistência passa por `getPersistence()`/`setPersistence()` com implementação local em `local-persistence.js`. Rotas, hash, `<base>` e PWA vivem só no boot standalone (`main.js` + `standalone-routes.js`).

**Tech Stack:** Vite 8, CodeMirror 6, Playwright E2E (Edge), Biome, `vite-plugin-singlefile`, `vite-plugin-pwa`.

**Spec:** `docs/superpowers/specs/2026-12-21-embeddable-editor-design.md`

## Global Constraints

- Biome: `noExcessiveLinesPerFile` max 200, `noExcessiveLinesPerFunction` max 50; `npm run check` = `biome ci . && npm run build && npm run test:e2e` deve passar.
- Sem novas dependências. Manter textos/IDs/atributos existentes em português e os seletores usados pela suíte E2E (`#copy`, `#status`, `#outline`, `#tasks`, `#unsaved-dialog`, `body[data-layout]`, `body.outline-open`, `body.tasks-open`, `--outline-w`/`--tasks-w` inline em `documentElement` no standalone).
- Um editor por página; `mountMarkdownEditor` lança `Error` se já montado; `destroy()` remove DOM injetado, listeners, timers e view.
- Mounted mode nunca escreve `location`/`history`, não registra service worker e não injeta `<base>`.
- Persistência nunca toca URL/history. Comportamento local padrão: FSA + IndexedDB `markdown-editor/handles` chaveado por rota `local/<nome>`; arquivo sem FSA é somente leitura.
- Testes E2E rodam contra `dist/index.html` em `file://` (helpers atuais); o teste mounted sobe Vite dev server programático.

## Review Focus

- Host com elemento/ID próprio igual (`#status`, `#editor`, `#topbar`): estilos e `byId` devem resolver só dentro de `.md-editor`, sem vazar CSS global nem `document.body` state.
- `destroy()` com autosave pendente/escrita em andamento: não deixar timers, listeners de `window`/`document`, nem view CodeMirror viva; remontar não pode duplicar listeners nem disparar save no documento antigo.
- Persistência custom lançando/rejeitando em `save`/`open`/`importLocalFile`: autosave deve mostrar "Falha ao salvar" e manter o texto; `open` nulo não deve limpar silenciosamente um documento aberto no host.
- Drop/locate no modo montado: `importLocalFile` com FSA ou arquivo somente leitura não pode alterar hash/URL nem disparar history; no standalone continua atualizando `#/local/<nome>` em HTTP(S) e não em `file://`.
- Standalone em subpasta/`file://`/`/local/x.md`: `<base>`, `navigateFallback`, PWA e layout com `body` como raiz precisam continuar idênticos.

---

### Task 1: Template injetado e remoção do plugin de includes

**Files:**
- Create: `src/app/template.js`
- Modify: `index.html`, `src/app/main.js`, `vite.config.js`
- Delete: `build/include-html.js`, `src/domains/layout/topbar.html`, `src/domains/layout/header-meta.html`, `src/domains/layout/resize-handles.html`, `src/domains/outline/outline.html`, `src/domains/tasks/tasks.html`, `src/domains/files/dialogs.html`, `src/domains/editor/editor.html`

**Interfaces:**
- Produces: `export const editorTemplate: string` em `src/app/template.js` — HTML de todos os partials, incluindo `<div data-editor-slot="topbar"></div>` vazio dentro de `#top-right` (primeiro filho) e o script de `<base>` fora do template (fica em `index.html`).
- Consumes: nada.

- [ ] **Step 1: Criar template**

Mover o conteúdo dos partials para `src/app/template.js` como template literal `export const editorTemplate = \`...\`;` preservando markup/IDs/atributos; inserir `<div data-editor-slot="topbar"></div>` como primeiro filho de `#top-right`. Manter a ordem topbar, outline, tasks, resize-handles, dialogs, editor.

- [ ] **Step 2: Shell e boot standalone**

`index.html`: manter `<head>` atual (incluindo script inline de `<base>`, ícones/metas), remover comentários `@include`, deixar `<body>` só com `<script type="module" src="/src/app/main.js"></script>`. `main.js`: importar `editorTemplate` e injetar com `document.body.insertAdjacentHTML("beforeend", editorTemplate)` antes de `initEditor(...)`.

- [ ] **Step 3: Remover plugin e partials**

`vite.config.js`: remover import/uso de `includeHtml`. Apagar `build/include-html.js` e os `.html` de domínio listados. Ajustar `biome.json` se `build/**` ficar sem arquivos (opcional; não quebrar).

- [ ] **Step 4: Verificar**

Run: `npm run build && npx playwright test tests/base.spec.js tests/header.spec.js --reporter=line`
Expected: PASS; `dist/index.html` único com markup inline e sem `@include`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: injetar template do editor e remover includes HTML"
```

---

### Task 2: Escopo CSS em `.md-editor`

**Files:**
- Create: `src/app/standalone.css`
- Modify: `src/styles/tokens.css`, `src/styles/base.css`, `src/app/app.css`, `src/app/main.js`, `src/domains/layout/layout.css`, `src/domains/layout/resize.css`, `src/domains/outline/outline.css`, `src/domains/tasks/tasks.css`, `src/domains/editor/editor.css`, `src/domains/editor/editor-blocks.css`, `src/domains/files/dialogs.css`

**Interfaces:**
- Produces: classe `.md-editor` como raiz de tokens/estado; `standalone.css` com regras `html, body { margin: 0; height: 100%; overflow: hidden; }` importado só por `main.js`.
- Consumes: Task 1 (template).

- [ ] **Step 1: Tokens e base**

`tokens.css`: trocar `:root` por `.md-editor` nos dois blocos (inclusive dentro de `@media (prefers-color-scheme: dark)`). `base.css`: regras atuais viram `.md-editor { margin: 0; height: 100%; width: 100%; overflow: hidden; position: relative; background: var(--bg); color: var(--fg); }`. Criar `src/app/standalone.css` com `html, body { margin: 0; height: 100%; overflow: hidden; }` e importar em `main.js`. `main.js` adiciona `document.body.classList.add("md-editor")` antes de inicializar.

- [ ] **Step 2: Prefixar seletores e trocar estado/fixed**

Em todos os CSS de domínio, prefixar cada seletor com `.md-editor` (ex.: `.md-editor #topbar`, `.md-editor .cm-editor`, `.md-editor #outline`, `.md-editor #unsaved-dialog`). Trocar `body...` por `.md-editor...`: `body[data-layout="push"].outline-open #editor` → `.md-editor[data-layout="push"].outline-open #editor`; `body.outline-open header#topbar` → `.md-editor.outline-open #topbar`; idem `tasks-open`; `body.resizing` → `.md-editor.resizing` e `body.resizing #x` → `.md-editor.resizing #x`. Em `outline.css`/`tasks.css`: `position: fixed` → `position: absolute` e `100vw - 48px` → `calc(100% - 48px)`. Em `editor.css`: `#editor` height `calc(100vh - var(--topbar-h))` → `calc(100% - var(--topbar-h))`; `.cm-content` min-height idem `calc(100% - var(--topbar-h))`. Em `resize.css`: `#outline-resize` left/right usam `calc(min(var(--outline-w, 260px), calc(100% - 48px)) - 6px)` (idem tasks).

- [ ] **Step 3: Verificar layout standalone**

Run: `npm run build && npx playwright test tests/drawer-resize.spec.js tests/header.spec.js tests/doc-count.spec.js tests/outline.spec.js tests/tasks.spec.js --reporter=line`
Expected: PASS; `body` continua com `data-layout`/classes e `--outline-w` inline em `documentElement`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "refactor: escopar CSS e estado visual em .md-editor"
```

---

### Task 3: Raiz DOM, geometria da raiz e ciclo de listeners

**Files:**
- Create: `src/app/dom.js`, `src/app/lifecycle.js`
- Modify: `src/app/main.js`, `src/app/state.js`, `src/domains/editor/editor.js`, `src/domains/layout/header.js`, `src/domains/layout/layout.js`, `src/domains/layout/resize.js`, `src/domains/layout/topbar.js`, `src/domains/outline/outline.js`, `src/domains/tasks/tasks.js`, `src/domains/files/status.js`, `src/domains/files/dialog-controls.js`, `src/domains/files/dialogs.js`, `src/domains/files/autosave.js`, `src/domains/files/documents.js`, `src/domains/files/storage.js`, `src/domains/files/drop.js`, `src/domains/files/locate.js`

**Interfaces:**
- Produces: `src/app/dom.js`: `setRoot(el: Element): void`, `getRoot(): Element`, `byId(id: string): Element` (querySelector dentro da raiz). `src/app/lifecycle.js`: `listen(target, type, handler, options?): void`, `onCleanup(fn: () => void): void`, `runCleanups(): void` (remove listeners registrados e executa cleanups; esvazia lista). `src/app/state.js`: `resetState(): void` resetando todos os campos para os defaults atuais.
- Consumes: Task 2.

- [ ] **Step 1: Criar dom/lifecycle/state reset**

`dom.js` guarda `root = document`; `setRoot` recebe elemento; `byId` retorna `root.querySelector("#"+id)` e lança erro se ausente? Retornar elemento (testes existentes garantem presença). `lifecycle.js` registra `removeEventListener` e callbacks; `runCleanups` executa em LIFO e esvazia. `state.js` adiciona `resetState()` que zera todos os campos atuais (`view:null`, `currentRoute:null`, `handledHref: location.href`, `fileName:""`, `readOnly:false`, timers/promises null, tokens 0 etc.).

- [ ] **Step 2: Refatorar refs de DOM para byId dentro de funções**

Remover todos os `const x = document.getElementById(...)` de módulo (header, layout, outline, tasks, status, dialog-controls, topbar, editor). Cada função resolve via `byId(...)`; em `dialog-controls.js` remover exports `unsavedDialog`/`notFoundDialog` e exportar `getUnsavedDialog()`/`getNotFoundDialog()` ou usar `byId("unsaved-dialog")` nos callers (`autosave.js`, `dialogs.js`, `documents.js`, `storage.js`). `editor.js`: mover listeners de `window` (`pointerdown/up/cancel/blur`) para dentro de `initEditor` usando `listen`; `parent: byId("editor")`; `matchMedia` listener via `listen`; `onCleanup(() => view.destroy())`.

- [ ] **Step 3: Estado visual e geometria na raiz**

`layout.js`, `outline.js`, `tasks.js`, `resize.js`: trocar `document.body` por `getRoot()`. `layout.js` `applyLayout`: largura `getRoot().clientWidth` no lugar de `window.innerWidth`; variáveis CSS: se `getRoot() === document.body` setar em `document.documentElement.style`, senão em `getRoot().style` (mantém testes standalone e escopa mounted). `header.js`, `resize.js`, `topbar.js` (tooltip) usam `getRoot().clientWidth`/rect da raiz no lugar de `window.innerWidth`/viewport fixo. Listeners globais: `listen(window, "resize", ...)` em `initLayout`; `listen(document, "visibilitychange", ...)`/`listen(window, "pagehide", ...)` em `initStorage`; `keydown` de Ctrl+S e Escape em `getRoot()`; `dragover`/`drop` em `getRoot()` (capture). `main.js`: `setRoot(document.body)` antes das inicializações.

- [ ] **Step 4: Verificar suíte standalone**

Run: `npm run build && npx playwright test --reporter=line`
Expected: PASS em toda a suíte atual (exceto se algum teste depender de listener global fora do body; corrigir para a raiz).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: raiz DOM escopada e ciclo de vida de listeners"
```

---

### Task 4: Contrato de persistência e implementação local

**Files:**
- Create: `src/domains/files/persistence.js`, `src/domains/files/local-persistence.js`
- Modify: `src/domains/files/handles.js`, `src/app/state.js`, `src/domains/files/autosave.js`, `src/domains/files/storage.js`, `src/domains/files/documents.js`, `src/domains/files/drop.js`, `src/domains/files/locate.js`, `src/domains/files/dialogs.js`, `src/app/main.js`

**Interfaces:**
- Produces (`persistence.js`): `assertPersistence(p): p` (valida funções `open/create/save/remove/importLocalFile`, lança `TypeError`), `setPersistence(p)`, `getPersistence()`.
  Documento: `{ id: string|null, name: string, text: string, readOnly: boolean }`.
  Contrato: `open(id) => Promise<Document|null>`; `create({ name?, text? }?) => Promise<Document|null>`; `save(doc, text) => Promise<boolean>`; `remove(id) => Promise<boolean>`; `importLocalFile({ file?, handle?, preferredId? }?) => Promise<{ document: Document|null, reason: "permission"|"read"|null }>`.
- Produces (`local-persistence.js`): `createLocalPersistence()` e `localPersistence` (instância padrão) usando FSA + IndexedDB; `handles.js` ganha `removeHandle(id): Promise<boolean>`.
- Consumes: Tasks 2–3; `state.js` troca `fileHandle` por `docId: string|null`.

- [ ] **Step 1: Implementar contrato e local**

`persistence.js` com JSDoc do contrato e registry ativo. `local-persistence.js`: `open(id)` lê handle do Map interno ou `getHandle(id)`, `readHandleText`, retorna doc ou null; `create({name="markdown.md", text=""}={})` usa `showSaveFilePicker` (AbortError/unsupported → null), valida nome `.md`/`.markdown`, deriva id com `routeForHandle`, persiste handle, grava texto e retorna doc; `save(doc, text)` resolve handle (Map ou `getHandle(doc.id)`) e grava via `createWritable/write/close` com abort em erro (lógica movida de `autosave.js`); `remove(id)` apaga do Map e chama `removeHandle(id)`; `importLocalFile({file, handle, preferredId=null})`: se handle → `readHandleText` primeiro (retorna `{document:null, reason}` em permission/read), depois `routeForHandle(handle, preferredId)`, `persistHandle` (falha ignorada), guarda handle no Map, retorna doc writable; se file → lê `file.text()` (erro → reason `"read"`), retorna `{ document: { id:null, name:file.name, text, readOnly:true }, reason:null }`; sem file/handle → `{document:null, reason:"read"}`. `handles.js` remove `bindHandleToRoute` (ou deixa sem uso até Task 6; remover na Task 6) e adiciona `removeHandle`.

- [ ] **Step 2: Refatorar estado/autosave/documentos**

`state.js`: `fileHandle` → `docId`. `autosave.js`: usa `state.docId`; `runWrites` chama `getPersistence().save({ id: docId, name: state.fileName, readOnly: false }, text)` e compara `docId !== state.docId`; remover `writeHandleText`; `flushSave`/`saveNow`/`nothingPending`/`scheduleSave` trocam `fileHandle` por `docId`. `storage.js`: `resetToEmptyDocument` zera `state.docId`. `documents.js`: `applyDocument(doc)` substitui `applyRouteDocument(handle, route, text)`: cancela save timer, limpa dirty/failed, seta `docId/fileName/readOnly`, `setCurrentRoute(doc.id ?? null)`, `loadEditorDocument(doc.text)`, `showFileStatus(doc.readOnly ? "Somente leitura" : "Salvo")`. `applySharedDocument` mantém status "Link compartilhado" e `docId=null`. `openRoute(route, token)` usa `getPersistence().open(route)` e `applyDocument`; falha → reset + `openNotFound(route)`. `main.js` chama `setPersistence(localPersistence)` antes de inicializar.

- [ ] **Step 3: Refatorar drop/locate para persistência**

`drop.js`: `resolveDroppedFile` retorna `{ file, handle }` (handle só se FSA; valida quantidade/extensão como hoje); `confirmReplaceCurrent` usa `state.docId === null`; `flushSave` se `state.docId !== null`; chama `getPersistence().importLocalFile({ file, handle })`; em `reason==="permission"` aviso "Permissão para salvar negada"; `reason==="read"` aviso "Não foi possível abrir o arquivo"; aplica `applyDocument(document)`; depois do apply, se `document.id` e HTTP(S), manter temporariamente `setHistoryUrl(appRouteUrl(document.id), "push")`/`setCurrentRoute` (removido na Task 6). `locate.js`: `pickLocalHandle` igual; chama `getPersistence().importLocalFile({ handle, preferredId: sameName ? route : null })`; falha → aviso "Não foi possível abrir o arquivo"; fecha not-found; `applyDocument(doc)`; atualiza URL temporariamente como acima se id e HTTP(S). Remover imports diretos de `handles.js`/`EditorState` em drop/locate.

- [ ] **Step 4: Verificar E2E de arquivos/rotas**

Run: `npm run build && npx playwright test tests/autosave.spec.js tests/file-drop.spec.js tests/local-route.spec.js tests/shared-route.spec.js --reporter=line`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: extrair contrato de persistência e implementação local"
```

---

### Task 5: API `mountMarkdownEditor`, eventos e exports

**Files:**
- Create: `src/app/index.js`, `src/app/mount.js`, `src/app/events.js`, `tests/fixtures/embed.html`, `tests/fixtures/embed.js`, `tests/mounted.spec.js`
- Modify: `src/app/main.js`, `src/app/state.js`, `src/domains/files/status.js`, `src/domains/files/documents.js`, `src/domains/files/autosave.js`, `src/domains/layout/topbar.js`, `src/domains/outline/outline.js`, `src/domains/files/dialogs.js`, `package.json`

**Interfaces:**
- Produces: `src/app/index.js`: `import "./app.css"; export { mountMarkdownEditor } from "./mount.js";`. `mountMarkdownEditor(container: Element, options?: { persistence?: Persistence, shareLinks?: boolean }) => Controller` com `destroy(): void`, `on(event, handler): () => void`, `getText(): string`, `getDocument(): { id, name, readOnly }`, `open(id): Promise<boolean>`, `create(input?): Promise<Document|null>`, `importFile(source?): Promise<{ document, reason }>`, `save(): Promise<void>`, `flush(): Promise<boolean>`. Eventos `document-change`, `document-open`, `save-status`. `package.json` `exports`: `"./app": "./src/app/index.js"`, `"./storage": "./src/domains/files/persistence.js"`, `"./storage/local": "./src/domains/files/local-persistence.js"`.
- Consumes: Tasks 3–4; `initTopbar({ shareLinks = false } = {})`; `mount.js` importa `localPersistence` de `"markdown-editor/storage/local"` (self-reference; validado com Vite 8).

- [ ] **Step 1: Escrever fixture e testes mounted (falham antes do mount)**

`tests/fixtures/embed.html`: página mínima com `<div id="host-root" style="height:480px;width:800px"></div>` e `<script type="module" src="./embed.js"></script>`. `embed.js`: importa `{ mountMarkdownEditor }` de `"markdown-editor/app"`, `{ assertPersistence }` de `"markdown-editor/storage"` e `{ localPersistence }` de `"markdown-editor/storage/local"` (expõe `window.__localPersistence = localPersistence` para o teste provar os três exports); cria persistência em memória (Map `docs`, log em `window.__calls`) com as 5 operações; `window.__editor = mountMarkdownEditor(hostRoot, { persistence: assertPersistence(persistence) })`; registra em `window.__events` os três eventos. `tests/mounted.spec.js`: inicia Vite dev server programático (`createServer({ root: process.cwd(), server: { port: <porta livre via net>, strictPort: true } })`, `listen()`, fecha em `afterAll`); testes:
1. goto fixture com `#/host/route`; `.md-editor .cm-content` visível; `[data-editor-slot="topbar"]` existe e vazio; anexar `<button>` no slot funciona; `body` sem classe `md-editor`/`data-layout`; URL/hash inalterados; nenhum `<base>`; `navigator.serviceWorker.getRegistrations()` vazio.
2. `__editor.create({name:"nota.md", text:"# A"})` abre "# A", dispara `document-open`; digitar dispara `document-change`; autosave chama `save` com id e texto final, status "nota.md · Salvo", evento `save-status` `saved`; Ctrl+S chama save.
3. `destroy()` esvazia `#host-root`, remove classe `md-editor`, não há erros ao digitar/clicar depois; remontar via nova chamada no fixture (função exposta `window.__mount`) funciona; URL continua inalterada.

- [ ] **Step 2: Rodar para ver falhar**

Run: `npx playwright test tests/mounted.spec.js --reporter=line`
Expected: FAIL (fixture importa `markdown-editor/app` inexistente).

- [ ] **Step 3: Implementar eventos e mount**

`events.js`: `on(event, handler)` (retorna unsubscribe), `emit(event, payload)` (copia set antes de iterar), `clearEvents()`. `mount.js`: `assertPersistence(options.persistence ?? localPersistence)`; lança `Error("Markdown editor already mounted")` se `state.view`; `setRoot(container)`; `setPersistence`; `container.classList.add("md-editor")`; guarda nós adicionados ao injetar `editorTemplate`; `resetState()`; inicializa `initEditor({ onDocChange: onDocumentChange })`, `initLayout`, `initOutline`, `initTasks`, `initTopbar({ shareLinks: options.shareLinks === true })`, `renderOutline`, `renderTasks`, `updateDocCount`, `applyLayout`, `initStorage`, `initDialogs` — **não** chama `initDocuments`/rotas/PWA; controller: `open` (getPersistence().open → applyDocument; retorna `false` se null **sem alterar o documento atual**), `create` (persistence.create → applyDocument; retorna doc ou null), `importFile` (persistence.importLocalFile → applyDocument se doc; retorna result), `save: saveNow`, `flush: flushSave`, `getText`, `getDocument`, `on: onEvent`, `destroy`: `cancelSaveTimer()`, `runCleanups()`, `clearEvents()`, `resetState()`, remover nós injetados e classe, `setRoot(document)`. `index.js` importa `./app.css` e exporta mount. `main.js`: remove import de `app.css`; importa mount de `./index.js` e `localPersistence`; `const editor = mountMarkdownEditor(document.body, { persistence: localPersistence, shareLinks: true })`; mantém `initDocuments()`/startup route por enquanto. `topbar.js`: `initTopbar({ shareLinks = false } = {})`; se falso, `byId("share").hidden = true` e não registra click de share. `documents.js`: `applyDocument`/`applySharedDocument` emitem `document-open` com `{ document: { id: state.docId, name: state.fileName, readOnly: state.readOnly } }`; `onDocumentChange` emite `document-change` com `{ text: state.view.state.doc.toString() }` antes do return de `openingFile`? emitir sempre após render. `status.js` `showFileStatus` emite `save-status` com mapa `"Salvando…"→"saving"`, `"Salvo"→"saved"`, `"Falha ao salvar"→"failed"`, `"Somente leitura"→"readonly"`. `package.json` exports.

- [ ] **Step 4: Rodar mounted + suíte**

Run: `npm run build && npx playwright test tests/mounted.spec.js --reporter=line`
Expected: PASS. Depois `npx playwright test tests/base.spec.js tests/share-button.spec.js --reporter=line` PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: expor mountMarkdownEditor com eventos e exports de pacote"
```

---

### Task 6: Isolar roteamento no boot standalone

**Files:**
- Create: `src/app/standalone-routes.js`
- Modify: `src/app/main.js`, `src/domains/files/documents.js`, `src/domains/files/drop.js`, `src/domains/files/locate.js`, `src/domains/files/handles.js`, `src/domains/files/dialogs.js`, `tests/mounted.spec.js`
- Test: `tests/mounted.spec.js`, suíte standalone existente

**Interfaces:**
- Produces: `initStandaloneRoutes(controller)` em `src/app/standalone-routes.js` — registra `popstate`/`hashchange` (via `listen`), escuta `controller.on("document-open", ...)`: se `document.id && document.name` e protocolo HTTP(S), `setHistoryUrl(appRouteUrl(document.id), "push")` e `setCurrentRoute(document.id)` (no-op se href já igual); retorna `{ start(): void }` que executa `readStartupRoute()` e abre shared/rota como hoje. Move para cá `openRoute`, `openSharedRoute`, `applySharedDocument`? Manter `applySharedDocument` em `documents.js` se usado; mover `restoreRouteUrl`, `handlePopState`, `onLocationChange`, `initDocuments`, `openRoute` para standalone-routes.
- Consumes: Task 5 controller; `routes.js`, `documents.js` (`applyDocument`, `resetToEmptyDocument`), `storage.js`, `dialog-controls.js`, `persistence`.

- [ ] **Step 1: Adicionar testes mounted de URL/drop/share**

Em `tests/mounted.spec.js`, novo teste com fixture `embed-local` (novo arquivo `tests/fixtures/embed-local.html`/`.js` montando sem `persistence` e sem `shareLinks`, com hash inicial `#/host/route`): (a) botão `#share` oculto; (b) soltar arquivo `.md` sem FSA (usar `disableFsa`/`dropFile` de `helpers.js`) abre conteúdo, status "nota.md · Somente leitura", hash/URL inalterados; (c) `controller.open("id")` com persistência custom não altera URL. Rodar: `npx playwright test tests/mounted.spec.js --reporter=line` → novos asserts falham (drop altera URL/share visível se implementação anterior).

- [ ] **Step 2: Extrair rotas do standalone**

Criar `src/app/standalone-routes.js` com a lógica de `readStartupRoute`/`isSharedRoute`/`openSharedRoute`/`openRoute`/`handlePopState`/`onLocationChange`/`restoreRouteUrl`/`initDocuments` hoje em `documents.js`; usar `listen(window, "popstate"/"hashchange", ...)`. `openRoute` lê `getPersistence().open(route)` com token check e aplica doc; falha → `resetToEmptyDocument()` + `openNotFound(route)`. `openSharedRoute` usa `decodeSharedRoute` + `applySharedDocument`. `main.js`: após montar, `const routes = initStandaloneRoutes(editor); routes.start();`. `documents.js`: remover funções de rota/popstate/initDocuments/restoreRouteUrl/openRoute/openSharedRoute e imports de routes não usados; manter `applyDocument`, `applySharedDocument`, `showSharedStatus`, `onDocumentChange`; `applyDocument` não mexe em URL.

- [ ] **Step 3: Remover side effects de URL de drop/locate/handles**

`drop.js`: remover `setHistoryUrl/appRouteUrl/setCurrentRoute` adicionados na Task 4; `applyDocument` emite `document-open` e o listener standalone faz o push (funciona para drop, locate, open/create). `locate.js`: idem; `bindHandleToRoute` não é mais usado — remover de `handles.js` (e imports de routes que ficarem sem uso). `dialogs.js` `not-found-locate` continua chamando `locateMissingFile` (standalone only; mounted nunca abre not-found). `documents.js` `applySharedDocument` seta `currentRoute`? Shared URL já está no hash; `state.currentRoute = route` deve ser setado em `openSharedRoute`/standalone (manter `setCurrentRoute(route)` lá).

- [ ] **Step 4: Verificar mounted + rotas standalone**

Run: `npm run build && npx playwright test tests/mounted.spec.js tests/local-route.spec.js tests/shared-route.spec.js tests/file-drop.spec.js tests/pwa.spec.js tests/base.spec.js --reporter=line`
Expected: PASS; mounted sem mudança de hash/URL; standalone mantém `#/local/<nome>`, popstate, shared, PWA.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: isolar roteamento e PWA no boot standalone"
```

---

### Task 7: Documentação e verificação final

**Files:**
- Modify: `README.md`
- Test: suíte completa

**Interfaces:**
- Consumes: Tasks 1–6.

- [ ] **Step 1: Documentar uso embutido**

Adicionar seção "Uso embutido" no README: imports via `markdown-editor/app`, `markdown-editor/storage`, `markdown-editor/storage/local`; exemplo de `mountMarkdownEditor(container, { persistence })` com container precisando de altura definida; contrato de persistência (5 métodos + Document); eventos `document-change`/`document-open`/`save-status`; métodos do controller; slot `[data-editor-slot="topbar"]`; aviso: mounted não mexe em URL/hash, não registra SW nem injeta `<base>`, botão share oculto a menos que `shareLinks: true`; uma instância por página e `destroy()`.

- [ ] **Step 2: Rodar check completo**

Run: `npm run check`
Expected: PASS (Biome + build + toda a suíte Playwright, incluindo `tests/mounted.spec.js`).

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "docs: documentar editor embutível e persistência plugável"
```
