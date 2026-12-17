# URL local por arquivo e header fixo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir favoritar arquivos locais via rota `local/<nome>.md` (handle FSA persistido, URL sem reload, modal de erro com Localizar arquivo) e fixar o topo com header de 48px que não sobrepõe nome/status/controles em telas pequenas.

**Architecture:** Tudo continua em `index.html`; a base HTTP é fixada por um `<base>` no `<head>`, handles são guardados em IndexedDB por caminho canônico e a URL acompanha abertura/histórico via `history.pushState`/`popstate`. `404.html` cobre o fallback estático do GitHub Pages redirecionando para `?file=local/...`, normalizado de volta para a URL limpa. O header vira uma faixa flex fixa de 48px com zonas esquerda/direita, sem borda inferior; o editor começa abaixo dela, enquanto drawers e alças continuam em altura total desde o topo (conteúdo dos drawers com padding abaixo do header); em `push`, o header é deslocado junto com o editor pelas mesmas margens dos drawers.

**Tech Stack:** HTML/CSS/JS ESM sem build, CodeMirror 6 via esm.sh, IndexedDB + File System Access API, Playwright (`msedge`) com servidor estático de teste.

**Spec:** [docs/superpowers/specs/2026-12-18-local-url-header-design.md](../specs/2026-12-18-local-url-header-design.md)

## Global Constraints

- Lógica em `index.html`; não adicionar dependências nem build. Imports CDN atuais (CodeMirror 6 e Mermaid 13) ficam iguais.
- Preservar comportamento de preview/cópia exata/autosave 500ms/Ctrl+S/drawers/alertas/Mermaid e os IDs existentes `#status`, `#copy`, `#top-right`, `#doc-count`, `#outline-toggle`, `#tasks-toggle`, `#outline`, `#tasks`, `#resize`, `#editor`, `#unsaved-dialog`.
- Header: `--topbar-h: 48px`; zona esquerda `[índice] [status truncável]`, zona direita `[contador] [Copiar markdown] [tarefas]`; contador oculto quando `window.innerWidth < 52 + 160 + 8 + docCountWidth + 8 + copyWidth + 8 + tasksToggleWidth + 16` (mínimo de 160px para o status).
- Rota canônica: `local/` + `encodeURIComponent(nome)` com um único segmento, extensão `.md`/`.markdown` case-insensitive, sem `/`, `\`, caracteres de controle, `.`/`..` ou percent-encoding inválido. Base do app é a URL do diretório (`document.baseURI` após `<base>`, ex.: `/app/`).
- Persistência/URL só para FSA em `http:`/`https:`; drop sem FSA (somente leitura) e `file://` não alteram URL nem persistem handle.
- `tests/base.spec.js` é imutável (em especial o teste HTTP existente). Não tocar/commitar o `README.md` não rastreado do usuário.
- Testes focados: `npx playwright test tests/<arquivo>.spec.js --reporter=line`; suíte completa antes de cada commit: `npx playwright test --reporter=line`. Flakes conhecidos: `autosave.spec.js` teste 1 e `drawer-resize.spec.js` testes 1/5; se falharem por carga, rerodar isolados e registrar.

## Review Focus

1. Arquivo vinculado somiu/foi removido → abrir o favorito mostra modal "Arquivo não encontrado" com Localizar/Cancelar (Task 3, teste de arquivo removido do OPFS).
2. Rota/`?file` malicioso (`..`, `%2F`, barras, extensão errada) → não normaliza URL nem abre/mostra modal; validação rejeita (Task 3, teste de rota inválida).
3. Handle não cloneável/IDB indisponível → abrir e editar continuam funcionando; falha de persistência não quebra o editor (Task 2, teste com stub não serializável em HTTP).
4. Voltar/avançar com edição pendente → flush da gravação atual antes de limpar/trocar; conteúdo no OPFS atualizado (Task 3, teste de popstate com escrita pendente).
5. Tela estreita com nome longo e ambos drawers → header sem sobreposição/overflow, contador oculto, controles clicáveis, drawers abaixo do header (Task 1, `tests/header.spec.js`).

---

### Task 1: Header fixo de 48px e ajuste dos testes de geometria

**Files:**
- Modify: `index.html` (CSS `:root` vars, `#top-right`, `#doc-count`, `#copy`, `#status`, `#outline-toggle`, `#outline`, `#tasks`, `#editor`, `.drawer-resize`, `.cm-editor`, `.cm-content`; HTML do `<body>` até `#unsaved-dialog`; JS `fitDocCount`/`measureDocCount`)
- Modify: `tests/outline.spec.js`, `tests/tasks.spec.js`, `tests/drawer-resize.spec.js`, `tests/doc-count.spec.js`, `tests/save-status-table.spec.js`
- Create: `tests/header.spec.js`

**Interfaces:**
- Produces: `header#topbar` fixo com `height: var(--topbar-h)` (`48px`), `z-index: 30`, `display:flex`, `align-items:center`, `gap:12px`, `padding:0 16px 0 12px`, `background:var(--bg)`, sem `border-bottom` (`border-bottom: none`), `box-sizing:border-box`.
- Produces: `#topbar-left` (`flex:1 1 auto; min-width:0; display:flex; align-items:center; gap:12px;`) contendo `#outline-toggle` (estático, 28×28) e `#status` (`flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;`); `#top-right` estático dentro do header (`flex:none; display:flex; align-items:center; gap:8px;`) mantendo filhos `["doc-count","copy","tasks-toggle"]`.
- Produces: `#editor { height: calc(100vh - var(--topbar-h)); margin-top: var(--topbar-h); }` e `.cm-editor { height: 100%; }`; `.cm-content { min-height: calc(100vh - var(--topbar-h)); }`; `#outline` e `#tasks` com `top: 0; bottom: 0; padding-top: calc(var(--topbar-h) + 12px);` (painel em altura total desde o topo, header por cima e primeiro item abaixo de 48px); `#outline-resize`, `#tasks-resize` com `top: 0; bottom: 0`; `header#topbar` com `transition: margin-left 0.18s ease, margin-right 0.18s ease`, `body[data-layout="push"].outline-open header#topbar { margin-left: var(--outline-w, 260px); }`, `body[data-layout="push"].tasks-open header#topbar { margin-right: var(--tasks-w, 260px); }` e `body.resizing #topbar { transition: none !important; }`; remover regras `body.outline-open #status`, `body.outline-open #outline-toggle`, `body.tasks-open #top-right` e transições de posição dos controles.
- Produces: `fitDocCount()` mede `docCountWidth` e esconde `#doc-count` com `display:none` quando `window.innerWidth < 52 + 160 + 8 + docCountWidth + 8 + copyButtonEl.offsetWidth + 8 + tasksToggle.offsetWidth + 16`, senão `flex`.

- [ ] **Step 1: Criar `tests/header.spec.js` com os testes falhando**

```js
import { test, expect } from "@playwright/test";
import { openEditor, replaceDoc, installDropStub, dropFile } from "./helpers.js";

function collectErrors(page) { /* igual aos outros specs: pageerror + console error */ }

test("1. header fixo em 420px não sobrepõe status e controles e oculta contador", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 420, height: 700 });
  await openEditor(page);
  await installDropStub(page);
  await dropFile(page, "relatorio-final-de-projeto.md", "# Nota");
  await expect(page.locator("#status")).toHaveText("relatorio-final-de-projeto.md · Salvo");
  const header = await page.locator("#topbar").boundingBox();
  expect(Math.abs(header.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(header.height - 48)).toBeLessThanOrEqual(1);
  expect(Math.abs(header.width - 420)).toBeLessThanOrEqual(1);
  const toggle = await page.locator("#outline-toggle").boundingBox();
  const status = await page.locator("#status").boundingBox();
  const copy = await page.locator("#copy").boundingBox();
  const tasks = await page.locator("#tasks-toggle").boundingBox();
  for (const box of [toggle, status, copy, tasks]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(49);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(421);
  }
  expect(status.x).toBeGreaterThanOrEqual(toggle.x + toggle.width);
  expect(status.x + status.width).toBeLessThanOrEqual(copy.x + 1);
  expect(copy.x + copy.width).toBeLessThanOrEqual(tasks.x + 1);
  expect(await page.locator("#status").evaluate((el) => {
    const s = getComputedStyle(el);
    return { overflow: s.overflow, textOverflow: s.textOverflow, whiteSpace: s.whiteSpace };
  })).toEqual({ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
  await expect(page.locator("#doc-count")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("2. drawers e alças vão do topo até embaixo, header sem borda e editor começa abaixo do header", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 760, height: 700 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  await page.getByRole("button", { name: "Índice" }).click();
  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  const top = await page.locator("#topbar").boundingBox();
  const outline = await page.locator("#outline").boundingBox();
  const tasks = await page.locator("#tasks").boundingBox();
  const editor = await page.locator("#editor").boundingBox();
  const outlineToggle = await page.locator("#outline-toggle").boundingBox();
  const tasksToggle = await page.locator("#tasks-toggle").boundingBox();
  expect(Math.abs(top.height - 48)).toBeLessThanOrEqual(1);
  expect(await page.locator("#topbar").evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("0px");
  for (const box of [outline, tasks, await page.locator("#outline-resize").boundingBox(), await page.locator("#tasks-resize").boundingBox()]) {
    expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height - 700)).toBeLessThanOrEqual(2);
  }
  expect(editor.y).toBeGreaterThanOrEqual(47);
  const firstOutlineItem = await page.locator("#outline .outline-item").first().boundingBox();
  expect(firstOutlineItem.y).toBeGreaterThanOrEqual(48);
  const firstTaskItem = await page.locator("#tasks .tasks-item").first().boundingBox();
  expect(firstTaskItem.y).toBeGreaterThanOrEqual(48);
  expect(outlineToggle.y).toBeGreaterThanOrEqual(0);
  expect(outlineToggle.y + outlineToggle.height).toBeLessThanOrEqual(49);
  expect(tasksToggle.y).toBeGreaterThanOrEqual(0);
  expect(tasksToggle.y + tasksToggle.height).toBeLessThanOrEqual(49);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("3. em push o header é deslocado junto com o editor e não cobre o drawer", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await openEditor(page);
  await replaceDoc(page, "# Um\n\n- [ ] a");
  const header = page.locator("#topbar");
  const toggle = page.locator("#outline-toggle");
  const copy = page.locator("#copy");
  const tasksToggle = page.locator("#tasks-toggle");

  let box = await header.boundingBox();
  expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - 1000)).toBeLessThanOrEqual(1);

  await toggle.click();
  await page.waitForTimeout(350);
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 1000)).toBeLessThanOrEqual(2);
  let toggleBox = await toggle.boundingBox();
  expect(toggleBox.x).toBeGreaterThanOrEqual(260);
  const outlineBox = await page.locator("#outline").boundingBox();
  expect(Math.abs(outlineBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(outlineBox.y + outlineBox.height - 800)).toBeLessThanOrEqual(2);
  await expect(tasksToggle).toBeVisible();

  await page.getByRole("button", { name: "Tarefas" }).click();
  await page.waitForTimeout(350);
  box = await header.boundingBox();
  expect(Math.abs(box.x - 260)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.x + box.width - 740)).toBeLessThanOrEqual(2);
  toggleBox = await toggle.boundingBox();
  expect(toggleBox.x).toBeGreaterThanOrEqual(260);
  const copyBox = await copy.boundingBox();
  const tasksToggleBox = await tasksToggle.boundingBox();
  expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(740);
  expect(tasksToggleBox.x + tasksToggleBox.width).toBeLessThanOrEqual(740);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Rodar `npx playwright test tests/header.spec.js --reporter=line` e confirmar falha** (elementos `#topbar` inexistentes / geometria antiga).

- [ ] **Step 3: Implementar o header e ajustar CSS/JS em `index.html`**

Mover `#outline-toggle` e `#status` para `#topbar-left`; mover `#top-right` (com `#doc-count`, `#copy`, `#tasks-toggle` intactos) para dentro de `#topbar`. Manter `role="status"`/`aria-live` no `#status` e `aria-*` dos toggles. Não alterar `openEditor`/CodeMirror/preview. Simplificar `fitDocCount` conforme a fórmula das Interfaces; manter `measureDocCount` chamado em `updateDocCount`.

- [ ] **Step 4: Atualizar os testes existentes que fixavam coordenadas antigas, preservando a intenção**

Atualizações obrigatórias (sem mudar IDs/comportamento testado):
- `tests/outline.spec.js`: testes 10/11/16/17/18 — em `push` o header acompanha o editor (`headerBox.x ≈ 260` com índice aberto; toggle/status deslocados junto com header, `toggleBox.x ≈ headerBox.x + 12`, `statusBox.x ≈ headerBox.x + 52`), em calha/overlay o header fica em `x≈0` (`toggleBox.x ≈ 12`, `statusBox.x ≈ 52`); drawers em altura total (`navBox.y ≈ 0`, `navBox.y + navBox.height ≈ viewport`, primeiro item abaixo de 48px); centralização horizontal/widths e `centerX` continuam iguais; editor `editorBox.y >= 47`. Teste 14: altura do editor agora `innerHeight - 48` (`clientHeight >= innerHeight - 50`).
- `tests/tasks.spec.js`: testes 11/13/14/17/18 — em `push` o header acompanha o editor (`headerBox.x` e largura iguais às do `#editor`; `#copy`/`#tasks-toggle` dentro do header e do espaço do editor), em calha/overlay header em largura total; `copyBox` à esquerda de `tasksToggleBox`, drawer de tarefas com `navBox.y ≈ 0` e `navBox.height ≈ viewport` (primeiro item abaixo de 48px), e `copyBox.y + height <= 48`/`toggleBox.y + height <= 48`; larguras/centros de conteúdo e margins de `#editor` inalterados.
- `tests/drawer-resize.spec.js`: testes 2/4/9/10 — em `push` o header acompanha o editor (`headerBox.x = outlineWidth`, `headerBox.x + width = viewport - tasksWidth`; status/toggle/`#top-right` dentro desse intervalo, `statusBox.x ≈ headerBox.x + 52`, `toggleBox.x ≈ headerBox.x + 12`, `#top-right` right edge ≈ header right - 16), em calha/overlay header em largura total (x≈0, right≈viewport); validar controles no header (y < 48) e drawers em altura total desde `y=0` (primeiro item abaixo de 48px); remover `computed(status,"left")=472`, `computed(topRight,"right")=272/432/532/464` e checagens que exigiam controle fora do drawer em X (trocar por header deslocado + drawer `y≈0`); dragging/dblclick/teclado/larguras inalterados.
- `tests/doc-count.spec.js`: teste 4 — em `push` (1000px com tarefas abertas) contador e copy deslocam-se junto com o header para a esquerda, permanecem visíveis/ordenados nele (y < 48) e dentro da largura do editor, drawer `y ≈ 0` e primeiro item abaixo de 48px; teste 5 — trocar o cenário de drawers por `setViewportSize({width: 360,height:800})` para contador oculto e voltar a `1000x800` para visível (fórmula/limiar das Interfaces), sem depender da largura dos drawers.
- `tests/save-status-table.spec.js`: teste 9 — status centralizado com o toggle e `box.x ≈ headerBox.x + 52` (calha/overlay `headerBox.x≈0`; em 1000px com índice aberto `headerBox.x≈260`, status em `x≈312`), continua visível com drawer aberto (drawer em `y≈0`, status no header `y<48`) e sem overflow antes do header direito.

- [ ] **Step 5: Rodar focados `tests/header.spec.js`, `tests/outline.spec.js`, `tests/tasks.spec.js`, `tests/drawer-resize.spec.js`, `tests/doc-count.spec.js`, `tests/save-status-table.spec.js --reporter=line`; depois suíte completa; tudo passando (flakes conhecidos rerodados isolados).**

- [ ] **Step 6: Commit**

```bash
git add index.html tests/header.spec.js tests/outline.spec.js tests/tasks.spec.js tests/drawer-resize.spec.js tests/doc-count.spec.js tests/save-status-table.spec.js
git commit -m "feat: fix top header bar and update layout tests"
```

---

### Task 2: Base estável, rota local canônica e binding de handle no drop

**Files:**
- Modify: `index.html` (classic head script de `<base>`, módulo JS: helpers de rota/handle/IndexedDB, `openDroppedFile` integra persistência + `pushState`)
- Modify: `tests/helpers.js` (helpers OPFS/handle nativo para testes)
- Modify: `tests/pwa-server.js` (opção `{ serviceWorker = true }`, 404 de `sw.js` quando desabilitado)
- Create: `tests/local-route.spec.js` (testes 1–5 desta task; testes de startup/modal vêm na Task 3)

**Interfaces:**
- Produces (head, antes do `<link rel="manifest">`): classic script que, apenas em `http:`/`https:`, calcula `basePath` removendo `/local/<arquivo>.md|.markdown` do pathname (se presente) ou o último segmento do pathname, e insere `<base href>` no `<head>`; em `file://` não insere `<base>`.
- Produces (módulo):
  - `localRouteForName(name: string): string | null` — valida nome (extensão `.md|.markdown` case-insensitive; sem `/`, `\`, controles `\u0000-\u001f`, `.`/`..`; segmento único) e retorna `"local/" + encodeURIComponent(name)`.
  - `appRouteUrl(route: string): string` — `new URL(route, document.baseURI).href`.
  - `async function openHandleDb(): Promise<IDBDatabase>` (DB `"markdown-editor"`, versão 1, store `"handles"` com keyPath `"path"`), `async function getHandle(route: string): Promise<FileSystemFileHandle | null>`, `async function persistHandle(route: string, handle: FileSystemFileHandle): Promise<boolean>` (abre/put em transação, captura erro inclusive `DataCloneError` e retorna `false`), `async function sameEntry(a, b): Promise<boolean>` (usa `a.isSameEntry(b)` se existir, senão `false`).
  - `async function routeForHandle(handle, preferredRoute = null): Promise<string | null>` — se `preferredRoute` for válido, retorna ele; senão parte de `localRouteForName(handle.name)`, e para cada candidato `notas.md`, `notas-2.md`, `notas-3.md`… (sufixo antes da extensão): se não há handle salvo no candidato retorna candidato; se `sameEntry` com o salvo retorna candidato; senão próximo.
  - `async function bindHandleToRoute(handle, { preferredRoute = null, history = "push" } = {}): Promise<string | null>` — `routeForHandle`, `persistHandle` (falha ignorada), atualiza URL com `history === "replace" ? replaceState : pushState` para `appRouteUrl(route)` quando diferente de `location.href` (somente `http:`/`https:`), guarda `currentRoute = route` e retorna a rota.
  - `async function requestFilePermission(handle): Promise<boolean>` — `queryPermission({mode:"readwrite"})`; se `"prompt"`, `requestPermission({mode:"readwrite"})`; retorna `permission === "granted"`; qualquer exceção → `false`.
  - `async function readHandleText(handle): Promise<{ text: string | null, reason: "permission" | "read" | null }>` — usa `requestFilePermission`; falha de permissão → `reason:"permission"`; `getFile()/text()` falha → `reason:"read"`; sucesso → `{text, reason:null}`.
  - Estado `let currentRoute = null;` no módulo.
- Produces (test helper): `startStaticServer({ serviceWorker = true } = {})` em `tests/pwa-server.js`; `writeOpfsFile(page, dirName, name, content)`, `readOpfsFile(page, dirName, name)`, `installOpfsDropStub(page)` em `tests/helpers.js` (usa `navigator.storage.getDirectory()`, `window.__opfsDir` opcional; `getAsFileSystemHandle` retorna `FileSystemFileHandle` nativo do OPFS do arquivo dropado).
- Consumes: nada de tasks anteriores além do `index.html` já modificado na Task 1.

- [ ] **Step 1: Adicionar helpers de servidor/OPFS**

Em `tests/pwa-server.js`, aceitar `{ serviceWorker = true } = {}`; se `!serviceWorker && rel === "sw.js"` responder 404 `text/plain`; manter rotas atuais. (O fallback para `404.html` em paths desconhecidos fica para a Task 3.)

Em `tests/helpers.js`:
```js
export async function writeOpfsFile(page, dirName, name, content) {
  await page.evaluate(async ({ dirName, name, content }) => {
    const root = await navigator.storage.getDirectory();
    const parent = dirName ? await root.getDirectoryHandle(dirName, { create: true }) : root;
    const handle = await parent.getFileHandle(name, { create: true });
    const w = await handle.createWritable();
    await w.write(content);
    await w.close();
  }, { dirName, name, content });
}
export async function readOpfsFile(page, dirName, name) { /* getDirectoryHandle(dirName) -> getFileHandle -> getFile().text() */ }
export async function installOpfsDropStub(page) {
  await page.evaluate(() => {
    Object.defineProperty(DataTransferItem.prototype, "getAsFileSystemHandle", {
      configurable: true,
      value: async function () {
        const file = this.getAsFile();
        if (!file) return null;
        const root = await navigator.storage.getDirectory();
        const parent = window.__opfsDir ? await root.getDirectoryHandle(window.__opfsDir) : root;
        return parent.getFileHandle(file.name);
      },
    });
  });
}
```
Se o handle nativo do OPFS no Edge não expuser `queryPermission`/`requestPermission`, validar no teste; nesse caso o app deve tratar método ausente como permissão concedida apenas para handles nativos (não alterar mensagens do fluxo de drop com stub). Confirmar com o teste real.

- [ ] **Step 2: Escrever `tests/local-route.spec.js` (testes desta task) e confirmar falha**

```js
import { test, expect } from "@playwright/test";
import { openEditor, disableFsa, dropFile, installDropStub, fileUrl } from "./helpers.js";
import { installOpfsDropStub, readOpfsFile, writeOpfsFile } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

// collectErrors igual aos outros specs, mas permitindo filtrar a mensagem esperada de 404 de navegação
// quando o teste passa pelo 404.html (Task 3/4).

test("1. drop FSA em HTTP atualiza URL com pushState sem reload e autosave grava no handle", async ({ page }) => {
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.goto(server.url);
    await page.evaluate(() => { window.__marker = "same-document"; });
    await writeOpfsFile(page, "a", "notas.md", "# Nota");
    await page.evaluate(() => { window.__opfsDir = "a"; });
    await installOpfsDropStub(page);
    await dropFile(page, "notas.md", "# Nota");
    await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
    expect(page.url()).toBe(new URL("local/notas.md", server.url).href);
    expect(await page.evaluate(() => window.__marker)).toBe("same-document");
    expect(await page.evaluate(() => new URL("./", document.baseURI).href)).toBe(new URL("./", server.url).href);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + fim");
    await expect(page.locator("#status")).toHaveText("notas.md · Salvo");
    await expect.poll(() => readOpfsFile(page, "a", "notas.md"), { timeout: 3000 }).toBe("# Nota + fim");
  } finally { await server.close(); }
});

test("2. mesmo nome em arquivos diferentes ganha sufixo; mesmo handle reutiliza rota", async ({ page }) => {
  // writeOpfsFile dirs "a"/"b" notas.md com "# A"/"# B"; drop dir a -> local/notas.md;
  // drop dir b -> local/notas-2.md (doc "# B"); drop dir a -> local/notas.md (não -3, doc "# A").
});

test("3. falha ao persistir handle (stub não clonável) não impede abrir, editar e salvar", async ({ page }) => {
  // server HTTP sem SW; goto base; installDropStub (handle plain não clonável no IDB);
  // drop notas.md -> URL local/notas.md, status notas.md · Salvo; digitar x;
  // poll window.__writes.at(-1) === { name: "notas.md", text: "# Nota" + ... }; sem erros.
});

test("4. drop sem FSA continua somente leitura e não muda a URL", async ({ page }) => {
  // server HTTP sem SW; goto base; disableFsa; drop nota.md "# RO";
  // status "nota.md · Somente leitura"; page.url() === server.url; digitar não grava; sem erros.
});

test("5. file:// com FSA não reescreve a URL", async ({ page }) => {
  // openEditor; installDropStub; drop notas.md; status "notas.md · Salvo";
  // expect(page.url()).toBe(fileUrl); sem erros.
});
```

- [ ] **Step 3: Rodar `npx playwright test tests/local-route.spec.js --reporter=line` e confirmar falha** (URLs antigas/rota não implementada).

- [ ] **Step 4: Implementar em `index.html`**

1. Inserir o classic script de `<base>` no `<head>` antes do manifest; só em `http:`/`https:`; regex de rota `/^(?:.*\/)?local\/[^/]+\.(?:md|markdown)$/i` para detectar pathname profundo e cortar a base no diretório anterior a `local/`.
2. Implementar os helpers das Interfaces no início do módulo; manter `IndexedDB` em try/catch para não gerar erros de console quando indisponível.
3. Em `openDroppedFile` (ramo FSA): após validação/extensão e antes de ler, usar `readHandleText` para permissão/leitura (mensagens atuais preservadas: permissão → `"Permissão para salvar negada"`, leitura → `"Não foi possível abrir o arquivo"`). Após aplicar o documento com sucesso (`fileHandle`, `fileName`, `readOnly=false`, `view.setState`, status), chamar `await bindHandleToRoute(handle)` somente quando `fsa && (location.protocol === "http:" || location.protocol === "https:")`; ignorar retorno nulo sem quebrar o drop.
4. Manter ramo sem FSA igual (sem URL/IDB).

- [ ] **Step 5: Rodar focados `tests/local-route.spec.js` (testes 1–5), `tests/file-drop.spec.js`, `tests/autosave.spec.js`; ajustar se necessário e rodar suíte completa. Tudo passando.**

- [ ] **Step 6: Commit**

```bash
git add index.html tests/helpers.js tests/pwa-server.js tests/local-route.spec.js
git commit -m "feat: bind local file handles to stable local URL routes"
```

---

### Task 3: Reabrir por favorito/rota, popstate, `404.html` e modal de arquivo não encontrado

**Files:**
- Create: `404.html`
- Modify: `index.html` (helpers de parse de rota/startup, `openRoute`, `popstate`, `resetToEmptyDocument`, modal `#not-found-dialog`, handler Localizar arquivo)
- Modify: `tests/pwa-server.js` (paths `/app/...` não encontrados servem `404.html` com status 404)
- Modify: `tests/local-route.spec.js` (adicionar testes 6–11 abaixo)

**Interfaces:**
- Consumes Task 2: `localRouteForName`, `appRouteUrl`, `getHandle`, `persistHandle`, `bindHandleToRoute`, `readHandleText`, `currentRoute`, `startStaticServer`, helpers OPFS.
- Produces:
  - `routeFromRelativePath(value: string): string | null` — aceita `local/<segmento>` (`^local/` case-insensitive), exige um segmento sem `/` literal, `decodeURIComponent` em try/catch e delega a `localRouteForName`.
  - `routeFromPathname(pathname: string): string | null` — remove o prefixo `new URL("./", document.baseURI).pathname`; resto deve ser `local/<segmento>` sem `/`; decodifica e delega a `localRouteForName`.
  - `readStartupRoute(): string | null` — se `?file=` existir e `routeFromRelativePath(file)` for válido, faz `history.replaceState(null, "", appRouteUrl(route))` e retorna a rota; senão retorna `routeFromPathname(location.pathname)`. `?file` inválido é ignorado sem alterar URL/modal.
  - `resetToEmptyDocument()` — cancela timer de save, zera `saveDirty/lastWriteFailed`, `fileHandle=null`, `fileName=""`, `readOnly=false`, `currentRoute=null`, `view.setState(EditorState.create({ doc: "", extensions: editorExtensions }))`, re-renderiza outline/tasks/contador, `lastSavedText=""`, limpa status (remove warning timer/texto).
  - `async function openRoute(route: string): Promise<boolean>` — lê `getHandle(route)`; se nulo ou `readHandleText` falhar (`text===null`), chama `resetToEmptyDocument()` e abre modal de erro para a rota, retornando `false`. Se ok, aplica documento (`fileHandle=handle`, `fileName=handle.name`, `readOnly=false`, `currentRoute=route`, `lastSavedText=doc`, status `${fileName} · Salvo`, foco), retorna `true`. Não altera a URL.
  - DOM modal: `<dialog id="not-found-dialog" aria-labelledby="not-found-title"><h2 id="not-found-title">Arquivo não encontrado</h2><p>...</p><div class="not-found-actions"><button id="not-found-locate" type="button">Localizar arquivo</button><button id="not-found-cancel" type="button">Cancelar</button></div></dialog>`; estilos equivalentes a `#unsaved-dialog`.
  - `404.html`: script inline calcula `match = location.pathname.match(/^(.*\/)local\/([^/]+)$/)`; `basePath = match ? match[1] : "/"`; se houver segmento, `decodeURIComponent` (try/catch) e redireciona com `location.replace` para `new URL(basePath, location.origin)` com `searchParams.set("file", "local/" + encodeURIComponent(name))`; sem segmento, vai para a base.
- Produces (test helper): `installOpfsPickerStub(page, dirName, name)` em `tests/helpers.js` (define `window.showOpenFilePicker = async () => [handle OPFS do arquivo indicado]`).

- [ ] **Step 1: Estender `tests/pwa-server.js` e helpers de teste**

Para paths `/app/...` inexistentes (arquivo não encontrado ou extensão sem MIME) responder `404.html` com status 404 e `Content-Type: text/html; charset=utf-8`; manter os demais 404 de método/segurança como estão. Em `tests/helpers.js`, adicionar `installOpfsPickerStub`:
```js
export async function installOpfsPickerStub(page, dirName, name) {
  await page.evaluate(async ({ dirName, name }) => {
    window.showOpenFilePicker = async () => {
      const root = await navigator.storage.getDirectory();
      const parent = dirName ? await root.getDirectoryHandle(dirName) : root;
      return [await parent.getFileHandle(name)];
    };
  }, { dirName, name });
}
```

- [ ] **Step 2: Adicionar testes 6–11 em `tests/local-route.spec.js` e confirmar falha**

Testes (usar servidor `{ serviceWorker: false }`; deixar `collectErrors` ignorar apenas mensagens de console de recurso 404 de navegação esperada ao carregar `/app/local/...` direto, mantendo `pageerror` sempre fatal):
```js
test("6. favorito carrega rota direta via 404.html, normaliza URL e reabre handle do IndexedDB", async ({ page }) => {
  // escrever OPFS dir "a" notas.md "# Nota"; drop na base via OPFS -> URL /app/local/notas.md;
  // page.reload(); aguardar .cm-content e status "notas.md · Salvo";
  // expect(page.url()).toBe(/app/local/notas.md); copy/conteúdo "# Nota"; sem pageerrors.
});

test("7. rota sem handle mostra modal de erro, limpa URL e Cancelar fecha", async ({ page }) => {
  // goto deep /app/local/sumido.md; expect #not-found-dialog visível; título "Arquivo não encontrado";
  // botões visíveis; page.url() /app/local/sumido.md (normalizada sem query);
  // click #not-found-cancel -> dialog oculto, editor vazio, URL permanece /app/local/sumido.md.
});

test("8. handle salvo cujo arquivo foi removido cai na modal", async ({ page }) => {
  // OPFS dir "a" apagado.md "# Apagado"; drop -> local/apagado.md;
  // removeEntry("apagado.md") via root; reload -> modal visível.
});

test("9. Localizar arquivo com nome diferente vincula, abre e atualiza URL; com nome igual mantém a rota", async ({ page }) => {
  // Caso A: goto /app/local/antigo.md -> modal; write OPFS dir "a" novo.md "# Novo";
  // installOpfsPickerStub(page,"a","novo.md"); click #not-found-locate;
  // dialog oculto; URL /app/local/novo.md; status "novo.md · Salvo"; doc "# Novo";
  // reload -> reabre direto "# Novo" status "novo.md · Salvo".
  // Caso B (outro goto): /app/local/recuperado.md -> modal; picker OPFS a/recuperado.md "# Rec";
  // click locate -> URL continua /app/local/recuperado.md; doc "# Rec"; reload reabre.
});

test("10. cancelar picker mantém modal; API ausente avisa e mantém modal", async ({ page }) => {
  // goto /app/local/sumido.md -> modal; window.showOpenFilePicker = async () => { throw new DOMException("x","AbortError"); };
  // click locate -> modal continua visível e nenhum status de erro;
  // window.showOpenFilePicker = undefined; click locate -> status "Localizar arquivo não é suportado neste navegador"; modal visível.
});

test("11. popstate reabre arquivos (com flush pendente) e rota não-local limpa o editor", async ({ page }) => {
  // base -> drop OPFS a.md "# A" -> local/a.md -> drop b.md "# B" -> local/b.md;
  // editar b.md acrescentando "!" e imediatamente history.back(); expect URL local/a.md,
  // status "a.md · Salvo", doc "# A"; poll OPFS b.md === "# B!" (flush antes de trocar);
  // history.forward() -> local/b.md, status "b.md · Salvo", doc "# B!";
  // history.back() -> local/a.md; history.back() -> base server.url, status vazio, editor vazio.
});

test("12. rota/query maliciosa não normaliza nem abre modal", async ({ page }) => {
  // goto server.url + "?file=local/..%2Fsegredo.md" (ou /app/?file=local/..%2Fsegredo.md):
  // expect dialog #not-found-dialog oculto; editor vazio; URL mantém ?file=... sem replaceState.
});
```

- [ ] **Step 3: Rodar `npx playwright test tests/local-route.spec.js --reporter=line` e confirmar falhas dos testes novos.**

- [ ] **Step 4: Implementar `404.html` e integração em `index.html`**

1. Criar `404.html` conforme a Interface em português mínimo (`<meta charset="utf-8">`, script inline; sem dependências).
2. No módulo de `index.html`, implementar `routeFromRelativePath`, `routeFromPathname`, `readStartupRoute` (com normalização `replaceState` de `?file`), `resetToEmptyDocument`, modal `#not-found-dialog` (reutilizar o estilo de `#unsaved-dialog`: seletor de estilo comum ou regras equivalentes; `::backdrop` e botões iguais).
3. Implementar `openRoute`: ao falhar, `resetToEmptyDocument()` + abrir modal guardando `missingRoute = route` (não alterar URL); ao sucesso, aplicar documento com `fileHandle` vinculado e status. Chamar `const startup = readStartupRoute(); if (startup) void openRoute(startup);` após a inicialização do editor/render (antes ou depois de `applyLayout`, sem bloquear). Só considerar rotas em `http:`/`https:`? Em `file://`, pathname não casa com base/local; manter helpers seguros se chamados.
4. `popstate`: se `routeFromPathname(location.pathname)` for nulo → se `fileHandle && !readOnly` aguardar `flushSave()`; `resetToEmptyDocument()` e fechar modal; se rota existir e for igual a `currentRoute` com `fileHandle`, não fazer nada; senão aguardar `flushSave()` se houver arquivo vinculado, fechar modal, `await openRoute(route)`. Serializar navegações com token incremental (`navigationToken`) para ignorar resultado antigo se outra navegação começar.
5. Handler `#not-found-cancel` fecha o dialog (e limpa `missingRoute`); evento `close` do dialog limpa `missingRoute`. Handler `#not-found-locate`:
   - `const route = missingRoute ?? routeFromPathname(location.pathname);` se nulo fecha e retorna;
   - se `typeof window.showOpenFilePicker !== "function"` → `showWarning("Localizar arquivo não é suportado neste navegador")` e mantém modal;
   - chama `showOpenFilePicker({ multiple: false, types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }] })`; `AbortError` → mantém modal sem status; outros erros → `showWarning("Não foi possível abrir o arquivo")` e mantém modal;
   - handle inválido (não `kind === "file"` ou `!localRouteForName(handle.name)`) → `showWarning("Só arquivos .md ou .markdown")` e mantém modal;
   - `sameName = localRouteForName(handle.name) === route`; `targetRoute = sameName ? route : null`; `bound = await bindHandleToRoute(handle, { preferredRoute: targetRoute })` (para nome igual grava por cima do registro quebrado daquela rota; para nome diferente escolhe rota livre com sufixo) ; fecha modal; lê com `readHandleText(handle)`; se sucesso aplica documento com `currentRoute = bound`, `status "${handle.name} · Salvo"`; se falhar, `resetToEmptyDocument()` e reabre modal para `bound`.
   - Nota de permissão: para nome igual, o `preferredRoute` da Interface é explícito e ignora dedupe por outro handle; para o drop normal, `preferredRoute` continua `null`.
6. Ajustar `openDroppedFile` para reutilizar `bindHandleToRoute` sem duplicar `pushState` (já vem da Task 2). Manter mensagens existentes.

- [ ] **Step 5: Rodar focados `tests/local-route.spec.js`, `tests/file-drop.spec.js`, `tests/autosave.spec.js`, `tests/pwa.spec.js`; depois suíte completa. Tudo passando (ou flakes conhecidos rerodados isolados).**

- [ ] **Step 6: Commit**

```bash
git add 404.html index.html tests/helpers.js tests/pwa-server.js tests/local-route.spec.js
git commit -m "feat: reopen favorited local routes with 404 fallback and not-found dialog"
```

---

### Task 4: Service worker offline para rota local, bump de cache e testes PWA

**Files:**
- Modify: `sw.js` (`CACHE_NAME` para `markdown-editor-v2` + comentário de bump)
- Modify: `tests/pwa.spec.js` (atualizar nome do cache para v2 e adicionar teste offline de rota local)
- (Sem mudança de README; `README.md` do usuário permanece intocado.)

**Interfaces:**
- Consumes Task 2/3: rota `local/<arquivo>`, `404.html`, helpers OPFS de `tests/helpers.js`, `startStaticServer()` default (SW habilitado) de `tests/pwa-server.js`.
- Produces: `CACHE_NAME = CACHE_PREFIX + "v2"` com comentário `// Bump when the shell contents change; activate deletes older caches.`; `sw.js` continua network-first para navegação com fallback para `index.html` em cache (já cobre rota profunda offline) e cache-first para same-origin/CDNs.

- [ ] **Step 1: Atualizar `tests/pwa.spec.js` e adicionar o teste offline de rota local**

Substituir as três referências `markdown-editor-v1` por `markdown-editor-v2` (testes 2 e 4). Adicionar `test("6. rota local offline reabre o arquivo pelo SW e IndexedDB", async ({ page, context }) => { ... })` com timeout `90000`:
1. `const server = await startStaticServer();` `await page.goto(server.url);` `await waitControlledReady(page);`
2. escrever OPFS `offline.md` `"# Offline\n\n**forte**"`; instalar `installOpfsDropStub`; `dropFile(page, "offline.md", "# Offline\n\n**forte**")`; aguardar URL `.../app/local/offline.md` e status `"offline.md · Salvo"`.
3. `await context.setOffline(true); await page.reload({ timeout: 30000 });` aguardar `.cm-content` visível e status `"offline.md · Salvo"`; expectativa `page.url()` termina em `/app/local/offline.md`; verificar `.cm-strong` com `"forte"` e `#copy` copia o markdown exato; `expect(errors).toEqual([])`.
4. `finally { await context.setOffline(false).catch(() => {}); await server.close(); }`
5. Como o reload offline não passa por 404 online, `collectErrors` rigoroso (sem filtro) deve ficar vazio.

- [ ] **Step 2: Rodar `npx playwright test tests/pwa.spec.js --reporter=line` e confirmar falha do teste 6 (cache v1 / rota não coberta) antes do ajuste do SW.**

- [ ] **Step 3: Bumpar `sw.js`**

Alterar `CACHE_NAME` para `CACHE_PREFIX + "v2"` e adicionar o comentário de bump; não alterar estratégias de fetch (fallback de navegação para `index.html` já existe em `handleNavigate`). Atualizar as expectativas de cache em `tests/pwa.spec.js` para `v2`.

- [ ] **Step 4: Rodar focados `tests/pwa.spec.js` e `tests/local-route.spec.js`; depois suíte completa `npx playwright test --reporter=line`; tudo passando (flakes conhecidos rerodados isolados).**

- [ ] **Step 5: Commit**

```bash
git add sw.js tests/pwa.spec.js
git commit -m "feat: verify offline local routes with service worker cache v2"
```

---

## Execução e encerramento

- Executar via `superpowers:subagent-driven-development`: um implementador fresco por task, review de spec+qualidade por task, ledger em `.superpowers/sdd/` do plano, commits por task nesta branch `feat/local-file-url-header`.
- Spec/plano desta branch são commitados antes da Task 1 com `docs: add design and plan for local file URLs and fixed header`.
- Ao final: revisão final da branch inteira (modelo mais capaz disponível), corrigir achados, rodar suíte completa e reportar commits/riscos; não fazer merge/push sem pedido explícito.
