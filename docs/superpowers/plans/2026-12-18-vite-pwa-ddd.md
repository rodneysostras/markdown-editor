# Reestruturação Vite + PWA + DDD (issue #7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar o `index.html` monolítico em fatias verticais por domínio com build Vite single-file, PWA gerado pelo `vite-plugin-pwa`, gate Biome e deploy GitHub Pages, preservando todo o comportamento atual.

**Architecture:** `index.html` vira shell pequeno com includes HTML resolvidos por plugin próprio em `build/`. CSS e JS entram por `src/app/main.js`/`src/app/app.css` e saem inline/minificados em `dist/index.html` via `vite-plugin-singlefile`. Domínios em `src/domains/{layout,editor,outline,tasks,files}` compartilham um objeto `state` e uma composition root em `src/app/main.js`. `public/` fornece `404.html` e `icons/`; `vite-plugin-pwa` gera `sw.js` e `manifest.webmanifest`.

**Tech Stack:** Node 26/npm 11, Vite, `vite-plugin-singlefile`, `vite-plugin-pwa`, CodeMirror 6 via npm (`@codemirror/view`, `state`, `language`, `commands`, `lang-markdown`), `lz-string` npm, Biome, Playwright (`channel: "msedge"`), GitHub Actions Pages.

**Spec:** Issue `https://github.com/rodneysostras/markdown-editor/issues/7` (escopo, decisões, plano e critérios de aceite).

## Global Constraints

- `npm run build` gera `dist/index.html` com CSS/JS inline e minificados; sem chunks CSS/JS externos locais.
- `dist/` contém `index.html`, `sw.js`, `manifest.webmanifest`, `icons/` e `404.html`; nada de `dist/`, `node_modules/`, `test-results/` no git.
- App funciona via `file://` e em subpasta HTTP (`/app/` nos testes; Pages `/markdown-editor/`), incluindo `<base>` para `local/*`.
- Mermaid continua lazy em `https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs` com runtime cache Workbox; não embutir Mermaid.
- Manifest gerado pelo plugin mantém exatamente: `id:"./"`, `name:"Markdown Editor"`, `short_name:"Markdown"`, `description:"Editor markdown leve com preview ao vivo para GitHub Issues"`, `lang:"pt-BR"`, `start_url:"./"`, `scope:"./"`, `display:"standalone"`, `background_color:"#fffdf7"`, `theme_color:"#1e1e1e"`, 3 ícones atuais (192 any, 512 any, maskable 512).
- PWA: `generateSW`, precache com revision por conteúdo, `navigateFallback: "index.html"`, runtime cache `CacheFirst` para `cdn.jsdelivr.net`, Workbox runtime inline, registro sem `registerSW.js` extra, só em `http:`/`https:`.
- CSS sem CSS Modules/hash; preservar todas as classes, ids, textos e seletores atuais.
- CodeMirror e `lz-string` via npm (lz-string precisa ficar no bundle para rotas compartilhadas offline). Mermaid permanece no CDN.
- Estrutura: `src/app/`, `src/domains/{editor,outline,tasks,files,layout}/`, `src/shared/`, `src/styles/`, `public/`, `build/`.
- Biome: `style/noExcessiveLinesPerFile` max **200**; `complexity/noExcessiveLinesPerFunction` max **50**; aplicado em `src/`, `build/`, `index.html` e configs; ignora `dist/`, `node_modules/`, `docs/`, `test-results/`, `tests/`.
- Não criar testes unitários. Preservar e adaptar a suíte Playwright existente para `dist/`; atualizar `tests/pwa.spec.js` ao SW/manifest gerados.
- Scripts npm: `dev`, `build`, `preview`, `check` (`biome ci . && npm run build && npm run test:e2e`), `test:e2e`; manter `test` se útil.
- CI: job de qualidade em PR/push e deploy do `dist/` em push para `master` via `actions/deploy-pages`; sem artefatos de build commitados.
- Nenhuma mudança visual ou funcional nova; nada de redesign.

## Review Focus

- `file://`: nenhum erro de console/SW deve aparecer e o editor deve funcionar sem manifest/SW.
- Subpasta `/app/` e `/app/local/arquivo.md`: base relativa, `404.html`, `navigateFallback` e registro do SW corretos.
- SW gerado: `waitControlledReady` não pode depender do cache manual `markdown-editor-v3`; offline do shell, rota local, rota compartilhada e Mermaid pré-renderizado.
- Limites Biome: arquivos ≤200 linhas inclusive imports/comentários; funções reais ≤50 linhas (quebrar lógica, não comprimir em uma linha).
- Seletores/IDs/classes e textos exatos (acentuação PT-BR) preservados para a suíte E2E.

---

### Task 1: Toolchain, pipeline Vite single-file, PWA e harness de testes

**Files:**
- Create: `vite.config.js`, `build/include-html.js`, `biome.json`, `.gitignore`
- Modify: `package.json`, `package-lock.json`
- Move: `icons/*` → `public/icons/*`, `404.html` → `public/404.html`
- Delete: `sw.js`, `manifest.webmanifest`
- Move: CSS inline de `index.html` → `src/app/app.css`; JS inline → `src/app/main.js`
- Modify: `tests/helpers.js`, `tests/pwa-server.js`, `tests/base.spec.js`, `tests/pwa.spec.js`

**Interfaces:**
- Consumes: `index.html` atual e módulos CDN atuais.
- Produces: `npm run build` → `dist/{index.html,sw.js,manifest.webmanifest,404.html,icons/*}`; `fileUrl` aponta `dist/index.html`; `startStaticServer()` serve `dist/` sob `/app/`.

- [ ] Instalar deps: `npm install -D vite vite-plugin-singlefile vite-plugin-pwa @biomejs/biome` e `npm install @codemirror/view @codemirror/state @codemirror/language @codemirror/commands @codemirror/lang-markdown lz-string`; scripts `dev/build/preview/check/test:e2e`; `.gitignore` com `node_modules/`, `dist/`, `test-results/`, `.superpowers/`.
- [ ] Criar `vite.config.js` com `base: "./"`, plugin include caseiro (`<!-- @include caminho/relativo/a/src -->`, recursivo, erro se ausente, roda em dev e build), `viteSingleFile()`, `VitePWA` com `strategies: "generateSW"`, `injectRegister: null`, manifest exato, `workbox: { inlineWorkboxRuntime: true, navigateFallback: "index.html", globPatterns: ["**/*.{html,js,css,png,svg,webmanifest}"], runtimeCaching: [{ urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i, handler: "CacheFirst", options: { cacheName: "mermaid-cdn" } }] }`.
- [ ] Trocar imports CDN de CodeMirror/LZString em `src/app/main.js` por npm (`lz-string` default). Criar `src/app/pwa.js` que chama `registerSW({ immediate: true })` de `virtual:pwa-register` somente se `location.protocol` for `http:`/`https:`; remover script clássico de registro do HTML.
- [ ] Mover CSS inline para `src/app/app.css` e JS para `src/app/main.js`, importando `./app.css` no main; `index.html` mantém `<base>` script e `<link rel="manifest">`/ícones/metas (plugin/manifest cobrem dist).
- [ ] Adaptar harness: `tests/helpers.js` `fileUrl` para `dist/index.html`; `tests/pwa-server.js` servindo `dist/` (inclui MIME `.js`, fallback `404.html`); `tests/base.spec.js` e `tests/pwa.spec.js` leem de `dist/`, sem asserts do cache/registro manual antigos (`markdown-editor-v3`, `registerSW.js`, texto do sw estático); validar SW gerado controla a página, manifest dist e offline/cache Workbox + Mermaid.
- [ ] Rodar `npm run build` e `npx playwright test --reporter=line` — suíte verde.
- [ ] Commit: `feat: migrar build para Vite com PWA gerado`.

### Task 2: Shell HTML, partials e CSS por domínio

**Files:**
- Modify: `index.html`, `src/app/app.css`
- Create: partials `src/domains/layout/topbar.html`, `src/domains/layout/header-meta.html`, `src/domains/outline/outline.html`, `src/domains/tasks/tasks.html`, `src/domains/files/dialogs.html`; CSS `src/styles/tokens.css`, `src/styles/base.css`, `src/domains/{layout,editor,outline,tasks,files}/*.css`; `src/shared/util.js`

**Interfaces:**
- Produces: `index.html` shell ≤200 linhas com includes (`<!-- @include ... -->`) e ordem visual idêntica; CSS importado em `src/app/app.css`; `clamp` exportado de `src/shared/util.js`.

- [ ] Extrair blocos do body para partials (topbar/status/copy/share/toggles, drawers e resize handles, 4 dialogs, `#editor`), usando includes no shell sem alterar markup/ids/classes/textos.
- [ ] Separar CSS por tokens/base e domínio (layout, editor, outline, tasks, files), sem mudar seletores/valores; importar em ordem que preserve cascata atual.
- [ ] Mover `clamp` para `src/shared/util.js` e reutilizar.
- [ ] Rodar `npm run build` e suíte Playwright — verde.
- [ ] Commit: `refactor: extrair partials HTML e CSS por domínio`.

### Task 3: Domínio files — rotas e handles

**Files:**
- Create: `src/domains/files/routes.js`, `src/domains/files/handles.js`
- Modify: `src/app/main.js`

**Interfaces:**
- Produces em `routes.js`: `localRouteForName`, `appRouteUrl`, `setHistoryUrl`, `isLocalRoute`, `routeFromRelativePath`, `routeFromHash`, `textChecksum`, `sharedRouteForText`, `isSharedRoute`, `decodeSharedRoute`, `routeFromPathname`, `readStartupRoute` (assinaturas atuais). `setHistoryUrl` mantém `handledHref` via getter/estado de rotas exportado.
- Produces em `handles.js`: `openHandleDb`, `getHandle`, `persistHandle`, `sameEntry`, `routeForHandle`, `bindHandleToRoute`, `requestFilePermission`, `readHandleText` (assinaturas atuais).

- [ ] Mover funções intactas (ou com ajustes mínimos para exports) de `main.js` para os módulos; `main.js` importa e chama como antes.
- [ ] Rodar suíte Playwright focada em rotas/locais/share (`local-route`, `shared-route`, `share-button`) e depois suíte completa.
- [ ] Commit: `refactor: extrair rotas e handles do domínio files`.

### Task 4: Layout + outline + tasks

**Files:**
- Create: `src/domains/layout/layout.js`, `src/domains/layout/topbar.js`, `src/domains/outline/outline.js`, `src/domains/tasks/tasks.js`, `src/app/state.js`
- Modify: `src/app/main.js`, `src/app/app.css` se necessário

**Interfaces:**
- `src/app/state.js`: objeto mutável compartilhado `state` (`view`, `currentRoute`, etc.).
- `layout.js`: `applyLayout`, `maxWidthFor`, `measureHeaderParts`, `measureDocCount`, `fitHeader`, `attachResize`, `updateDocCount`, `focusHeaderToggle` (comportamento atual).
- `topbar.js`: listeners de copiar/compartilhar, feedback do share tooltip (comportamento atual).
- `outline.js`: `headingLabel`, `outlineHeadings`, `renderOutline`, `setOutlineOpen`, listeners de toggle/resize/click/Escape do índice.
- `tasks.js`: `tasksFor`, `pruneTaskEntries`, `buildTaskList`, `renderTasks`, `setTasksOpen`, listeners do drawer de tarefas.

- [ ] Criar `state.js` e migrar estado compartilhado necessário entre editor/layout/drawers/files.
- [ ] Extrair layout/topbar, outline e tasks; `main.js` apenas importa/inicializa e registra update listener chamando renderers.
- [ ] Rodar suíte Playwright (`header`, `drawer-resize`, `outline`, `tasks`, `doc-count`) e suíte completa.
- [ ] Commit: `refactor: extrair domínios layout, outline e tasks`.

### Task 5: Domínio editor

**Files:**
- Create: `src/domains/editor/{editor.js,mermaid.js,markdown.js,inline-widgets.js,code-widget.js,table-widget.js,decorations.js,live-preview.js}`
- Modify: `src/app/main.js`, `src/app/state.js` se necessário

**Interfaces:**
- `editor.js`: `initEditor()` cria `EditorView` com as mesmas extensions, efeitos e listeners (docChange → renderers/save/shared status; dark scheme → refresh preview) e popula `state.view`; `main.js` chama `initEditor()` antes dos renderers.
- `mermaid.js`: `loadMermaid`, `mermaidTheme`, `ensureMermaid`, `renderMermaidInto`.
- `markdown.js`: `directChildren`, `renderInline`, `tableRowCells`, `tableData`.
- Widgets classes nos 3 arquivos de widget; `live-preview.js`/`decorations.js`: `selectionTouches`, `getTree`, `findAlerts`, `collectHiddenBlocks`, `buildDecorations`, `livePreview`.
- Todos os imports CodeMirror vêm de npm; Mermaid continua no CDN via `loadMermaid`.

- [ ] Mover o código do editor em módulos, preservando widgets, classes CSS e passes de decoração.
- [ ] Rodar suíte Playwright (`alerts`, `inline`, `table`, `mermaid`, `block`, `cursor-navigation`, `save-status-table`, `pwa`) e suíte completa.
- [ ] Commit: `refactor: extrair domínio editor`.

### Task 6: Domínio files restante + composition root

**Files:**
- Create: `src/domains/files/storage.js`, `src/domains/files/documents.js`, `src/domains/files/dialogs.js`
- Modify: `src/app/main.js` (composition root mínimo), `src/app/state.js`

**Interfaces:**
- `storage.js`: `showStatus`, `showFileStatus`, `showWarning`, `cancelSaveTimer`, `scheduleSave`, `runWrites`, `flushSave`, `saveNow`, `finishUnsaved`, `askUnsaved`, `downloadCurrent`, `resetToEmptyDocument`, `loadEditorDocument`.
- `documents.js`: `applyRouteDocument`, `showSharedStatus`, `applySharedDocument`, `openInvalidShare`, `closeInvalidShare`, `closeShareLimit`, `openSharedRoute`, `closeNotFound`, `openNotFound`, `openRoute`, `restoreRouteUrl`, `handlePopState`, `onLocationChange`, `openDroppedFile`.
- `dialogs.js`: bindings dos dialogs/eventos de troca/descarte/fechar e drop global; `main.js` compõe editor → layout → drawers → storage/documents → startup (`readStartupRoute`).

- [ ] Extrair storage/autosave FSA, documentos/rotas/drop, dialogs e listeners globais; remover código residual de `main.js` deixando só imports/init/startup.
- [ ] Verificar que `src/app/main.js` e módulos não têm mais código inline legado do HTML.
- [ ] Rodar suíte Playwright completa — verde.
- [ ] Commit: `refactor: concluir domínio files e composition root`.

### Task 7: Biome, CI e README

**Files:**
- Create: `.github/workflows/ci.yml` (quality + deploy Pages em push `master`), possibly split de módulos/funções extras
- Modify: `biome.json`, `README.md`, arquivos em `src/`/`build/`/configs que excederem limites

**Interfaces:**
- Consumes: build e suíte `npm run check`.
- Produces: `biome ci .` verde com limites 200/50; workflow com job de qualidade e deploy de `dist/` via `actions/upload-pages-artifact` + `actions/deploy-pages`; README com fluxo.

- [ ] Configurar `biome.json` (formatter + linter, regras e ignore do Global Constraints) e rodar `npx biome ci .`; quebrar arquivos >200 linhas e funções >50 linhas em módulos/funções reais sem mudar comportamento.
- [ ] Criar workflow Actions: checkout, setup-node, `npm ci`, `npm run check`; em push `master`, `configure-pages`, `upload-pages-artifact` com `path: dist`, `deploy-pages` com permissions `contents: read`, `pages: write`, `id-token: write` e concurrency. Sem artefatos commitados.
- [ ] Atualizar README: comandos `npm install`, `npm run dev`, `npm run build`, `npm run preview`, `npm run test:e2e`, `npm run check`, deploy GitHub Pages via Actions (trocar Pages para GitHub Actions).
- [ ] Rodar `npm run check` — verde.
- [ ] Commit: `ci: adicionar gate Biome e deploy GitHub Pages`.

## Verificação final

- `npm run build`; conferir `dist/index.html` sem `<script src>`/`<link rel="stylesheet" href>` locais e presença de `dist/sw.js`, `dist/manifest.webmanifest`, `dist/icons/*`, `dist/404.html`.
- `npm run check` verde.
- `git status` limpo (ou só artefatos ignorados).
