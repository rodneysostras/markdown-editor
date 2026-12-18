# Hash Routing, Links Compartilhados e Botão de Compartilhar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mover arquivos locais para rotas hash (`#/local/...`), abrir documentos compartilhados via LZ-string (`#/shared/...`) e adicionar um botão de avião no header que copia o link do documento atual, com limites de tamanho e fallback de download.

**Architecture:** O app continua em `index.html`, `sw.js` e `404.html`, sem build. `appRouteUrl` passa a montar URLs com `#/`; `popstate` e `hashchange` alimentam o mesmo roteador; snapshots compartilhados carregam texto no editor sem handle nem autosave. O botão `#share` usa LZ-string 1.5.0 via esm.sh, checksum FNV-1a de 8 hex e limites medidos na URL absoluta final.

**Tech Stack:** HTML/CSS/JS inline, CodeMirror via esm.sh, LZ-string 1.5.0 via esm.sh, service worker, Playwright/Edge.

**Spec:** `docs/superpowers/specs/2026-12-18-hash-shared-routes-design.md`

## Global Constraints

- Runtime continua sem build e sem backend; dependência de runtime nova é só `import LZString from "https://esm.sh/lz-string@1.5.0"`.
- Rotas canônicas: `#/local/<encodeURIComponent(nome)>` e `#/shared/<8-hex-fnv1a>-<compressToEncodedURIComponent(texto)>`.
- Checksum é FNV-1a 32-bit sobre unidades UTF-16 do texto, 8 hex minúsculos; payload é lido cru, sem `URLSearchParams` nem `decodeURIComponent`.
- Textos exatos: status compartilhado `"Link compartilhado"`; cópia `"Link copiado"`; link longo `"Link copiado · pode falhar em alguns apps"`; falha `"Não foi possível copiar o link"`; `file://` `"Compartilhar link requer abrir o editor por HTTP(S)"`; download `"Download iniciado"`.
- Diálogo de limite: título `"Documento grande demais para link"`, texto `"O link passaria de 32.000 caracteres e pode não abrir em navegadores ou apps de mensagem. Baixe o arquivo .md para compartilhar."`, botões `"Baixar .md"` e `"Cancelar"`.
- Diálogo de link inválido: título `"Link inválido ou truncado"`, texto `"Não foi possível abrir o documento compartilhado."`, botão `"Fechar"`.
- `SHARE_WARN_URL_LENGTH = 2000`, `SHARE_MAX_URL_LENGTH = 32000`; medir `url.length` da URL absoluta completa.
- Em `file://`, não reescrever URL, não registrar SW e não copiar link de compartilhamento.
- `CACHE_NAME = "markdown-editor-v3"` depois da Task 1.
- Não mudar renderização, autosave local, atalhos existentes, modal de arquivo não encontrado nem comportamento de `file://` além do compartilhamento.

## Review Focus

- Payload LZ-string com `+` e `-`: parsing cru do hash precisa decodificar igual ao `sharedUrl` do teste, sem virar espaço nem quebrar no separador do checksum.
- Link truncado ou malformado com prefixo válido: precisa abrir o diálogo de inválido e editor vazio, nunca documento parcial.
- Documento compartilhado editado: URL não muda ao digitar; reload restaura snapshot; novo clique em Compartilhar usa o texto editado.
- Documento grande demais: não pode chamar clipboard; Cancelar/Escape fecham sem download; Baixar `.md` gera o markdown atual.
- `file://`: Compartilhar avisa e não grava URL `file:` no clipboard.
- Header com novo botão: em 240 px copy/share/tarefas cabem sem overflow; em 48 px só o toggle de tarefas fica visível; em 420 px tudo cabe e status continua com ellipsis.

---

### Task 1: Hash routing para arquivos locais, migração legada e cache v3

**Files:**
- Modify: `index.html` (helpers de rota/histórico: `appRouteUrl`, `routeFromHash`, `readStartupRoute`, `bindHandleToRoute`, `restoreRouteUrl`, listeners de navegação e startup)
- Modify: `404.html`
- Modify: `sw.js` (`CACHE_NAME`)
- Modify: `tests/helpers.js` (novo `routeUrl`)
- Modify: `tests/local-route.spec.js`
- Modify: `tests/pwa.spec.js`

**Interfaces:**
- Consumes: `localRouteForName(name)`, `routeFromRelativePath(value)`, `routeFromPathname(pathname)` já existentes.
- Produces (no módulo de `index.html`):
  - `routeFromHash(hash = location.hash): string | null` — só aceita `#/local/<rota-local-válida>` ou `#/shared/<resto>`; para shared devolve `"shared/" + resto` cru; outros valores/hash vazio retornam `null`.
  - `setHistoryUrl(url: string, history = "push"): void` — usa `pushState`/`replaceState` quando `url !== location.href` e atualiza `handledHref = location.href`.
  - `appRouteUrl(route: string): string` — retorna `new URL("#/" + route, document.baseURI).href`.
  - `handledHref: string` e `onLocationChange(): void` — `popstate` + `hashchange` chamam o mesmo handler; se `location.href === handledHref`, retorna; senão atualiza `handledHref`, incrementa `navigationToken` e chama `handlePopState(token)`.
  - `readStartupRoute(): string | null` — prioridade: hash válido; depois `?file=local/...` válido migrado com `setHistoryUrl(appRouteUrl(route), "replace")`; depois pathname legado `local/...` migrado do mesmo jeito; inválido não altera URL.
- Produces (test helper): `routeUrl(baseUrl, route)` em `tests/helpers.js` retorna `new URL("#/" + route, new URL("./", baseUrl)).href`.
- Produces (`404.html`): para `^(.*\/)local\/([^/]+)$`, faz `location.replace` para `<basePath>#/local/<encodeURIComponent(decodeURIComponent(nome))>`; sem match mantém redirecionamento para a raiz como hoje.
- Produces (`sw.js`): `CACHE_NAME = CACHE_PREFIX + "v3"`.

- [ ] **Step 1: Atualizar testes para URLs hash e escrever cenários legados**

Em `tests/helpers.js`, adicionar:

```js
export function routeUrl(baseUrl, route) {
  return new URL("#/" + route, new URL("./", baseUrl)).href;
}
```

Em `tests/local-route.spec.js`, importar `routeUrl` e trocar todas as expectativas de URL local de `new URL("local/<x>", server.url).href` para `routeUrl(server.url, "local/<x>")` (testes 1, 2, 3, 6, 7, 8, 9, 11, 13). Reescrever o teste 6 para cobrir os três caminhos:

```js
test("6. favorito em hash recarrega handle; URLs legadas local e ?file migram para hash", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  const dialog = page.locator("#not-found-dialog");
  try {
    await page.goto(server.url);
    await writeOpfsFile(page, "a", "notas.md", "# Nota");
    await page.evaluate(() => { window.__opfsDir = "a"; });
    await installOpfsDropStub(page);
    await dropFile(page, "notas.md", "# Nota");
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));

    await page.reload();
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(status(page)).toHaveText("notas.md · Salvo");
    expect(page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(dialog).toBeHidden();
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Control+C");
    expect(await readClipboard(page)).toBe("# Nota");

    await page.goto(new URL("local/notas.md", new URL("./", server.url)).href);
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");

    await page.goto(new URL("./?file=local%2Fnotas.md", server.url).href);
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/notas.md"));
    await expect(status(page)).toHaveText("notas.md · Salvo");
    await expect(page.locator(".cm-line").first()).toHaveText("# Nota");
  } finally { await server.close(); }
  expect(errors).toEqual([]);
});
```

No teste 12, acrescentar ao final, antes do `finally`:

```js
const hashUrl = server.url + "#/local/..%2Fsegredo.md";
await page.goto(hashUrl);
await expect(page.locator("#not-found-dialog")).toBeHidden();
await expect(page.locator(".cm-line").first()).toHaveText("");
expect(page.url()).toBe(hashUrl);
```

Em `tests/pwa.spec.js`, trocar as três referências a `"markdown-editor-v2"` por `"markdown-editor-v3"` (testes 2 e 4) e, no teste 6, trocar a expectativa final para `expect(page.url()).toMatch(/\/app\/#\/local\/offline\.md$/)`.

- [ ] **Step 2: Rodar os testes e confirmar falha**

Run: `npx playwright test tests/local-route.spec.js tests/pwa.spec.js --reporter=line`
Expected: FAIL nas expectativas de URL hash/redirect; os testes de manifest e cache v3 também falham até `sw.js` subir a versão.

- [ ] **Step 3: Implementar roteamento hash, migração e cache v3**

Em `index.html`:
- `appRouteUrl(route)` retorna `new URL("#/" + route, document.baseURI).href`.
- Adicionar `routeFromHash(hash = location.hash)`:
  - exige string começando em `"#/"`; `value = hash.slice(2)`;
  - tenta `routeFromRelativePath(value)` e retorna se válido;
  - se `value.startsWith("shared/")`, retorna `value` (o codec valida na Task 2);
  - senão `null`.
- Adicionar `let handledHref = location.href;` junto de `navigationToken`; criar `setHistoryUrl(url, history = "push")` conforme Interfaces. Usar em `bindHandleToRoute` (substitui chamada direta de history), em `readStartupRoute` (migrações com `"replace"`) e em `restoreRouteUrl` (com `"push"`).
- `readStartupRoute` segue a prioridade das Interfaces; `?file` inválido e pathname inválido não normalizam nem abrem modal.
- `handlePopState(token)` passa a ler `routeFromHash()`; remove o uso de `routeFromPathname(location.pathname)` para rota ativa (mantém a função só para migração). Condição de rota já aberta pode ser `if (route && route === currentRoute) return;`.
- Substituir o listener único de `popstate` por `onLocationChange` ligado em `popstate` e `hashchange` das Interfaces.
- No startup: `const startupRoute = readStartupRoute(); if (startupRoute) void openRoute(startupRoute);` permanece; a Task 2 adiciona o dispatch para shared.

Em `404.html`, montar `target = new URL(basePath, location.origin)`; se `match`, decodificar/validar com `decodeURIComponent` em `try/catch` e definir `target.hash = "#/local/" + encodeURIComponent(name)`; sempre `location.replace(target.href)`.

Em `sw.js`, trocar `CACHE_NAME = CACHE_PREFIX + "v2"` por `CACHE_PREFIX + "v3"`.

- [ ] **Step 4: Rodar os testes alvo e confirmar sucesso**

Run: `npx playwright test tests/local-route.spec.js tests/pwa.spec.js --reporter=line`
Expected: PASS (PASS inclui rotas legadas, offline local e cache v3).

- [ ] **Step 5: Commit**

```bash
git add index.html 404.html sw.js tests/helpers.js tests/local-route.spec.js tests/pwa.spec.js
git commit -m "feat: move local file routes to hash fragments"
```

---

### Task 2: Abrir snapshots compartilhados, validar checksum e tratar link inválido

**Files:**
- Modify: `package.json`, `package-lock.json` (devDependency `lz-string@1.5.0` só para testes)
- Modify: `tests/helpers.js` (novo `sharedUrl`)
- Create: `tests/shared-route.spec.js`
- Modify: `index.html` (import LZ-string, codec, carregamento shared, diálogo de link inválido, dispatch no histórico/startup)

**Interfaces:**
- Consumes: `routeFromHash`, `handlePopState`, `openRoute`, `resetToEmptyDocument`, `view`, `showStatus`, `showWarning`, `openingFile`, flags de save.
- Produces (no módulo):
  - `textChecksum(text: string): string` — FNV-1a 32-bit, 8 hex minúsculos.
  - `sharedRouteForText(text: string): string` — `"shared/" + textChecksum(text) + "-" + LZString.compressToEncodedURIComponent(text)`.
  - `isSharedRoute(route: unknown): boolean` — `typeof route === "string" && route.startsWith("shared/")`.
  - `decodeSharedRoute(route: string): string | null` — aceita `^shared/([0-9a-f]{8})-([A-Za-z0-9+$-]*)$`, descomprime em `try/catch`, retorna `null` para não-string, exceção ou checksum divergente.
  - `loadEditorDocument(text: string): string` — normaliza `\r\n?` para `\n`, troca o estado do CodeMirror com `openingFile` protegido, renderiza outline/tarefas/contador, foca a view, grava `lastSavedText` e retorna o doc normalizado; usado por `applyRouteDocument` e `applySharedDocument`.
  - `applySharedDocument(route: string, text: string): void` — limpa timers/flags de save, `fileHandle = null`, `fileName = ""`, `readOnly = true`, `currentRoute = route`, chama `loadEditorDocument(text)`, define `currentFileStatus = "Link compartilhado"` e `showStatus("Link compartilhado")`.
  - `openSharedRoute(route: string): boolean` — decodifica; inválido faz `resetToEmptyDocument()`, `openInvalidShare()` e retorna `false`; válido fecha modais, aplica e retorna `true`.
  - `openInvalidShare()`, `closeInvalidShare()` — controlam `#invalid-share-dialog`.
- Produces (test helper): `sharedUrl(baseUrl, text)` usa o mesmo checksum FNV-1a + `LZString.compressToEncodedURIComponent` e retorna `routeUrl(baseUrl, "shared/<checksum>-<payload>")`.
- HTML: `<dialog id="invalid-share-dialog" aria-labelledby="invalid-share-title">` com `h2#invalid-share-title` `"Link inválido ou truncado"`, `p` `"Não foi possível abrir o documento compartilhado."`, botão `#invalid-share-close` `"Fechar"`. Reutilizar o visual dos diálogos existentes, incluindo o diálogo nas regras CSS de `#unsaved-dialog, #not-found-dialog`.

- [ ] **Step 1: Adicionar dependência de teste e helper `sharedUrl`**

Run: `npm install --save-dev lz-string@1.5.0`
Em `tests/helpers.js`:

```js
import LZString from "lz-string";

export function sharedUrl(baseUrl, text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const checksum = (hash >>> 0).toString(16).padStart(8, "0");
  return routeUrl(baseUrl, `shared/${checksum}-${LZString.compressToEncodedURIComponent(text)}`);
}
```

- [ ] **Step 2: Escrever testes de rota compartilhada e confirmar falha**

Criar `tests/shared-route.spec.js` com `startStaticServer({ serviceWorker: false })`, `collectErrors` padrão e os casos abaixo.

Fixture com `+` e `-` no payload (gerador determinístico):

```js
function trickyDoc() {
  let text = "# Doc 3\n\n";
  let x = ((3 + 1) * 2654435761) >>> 0;
  for (let i = 0; i < 80; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    text += String.fromCharCode(32 + (x % 95));
  }
  return text;
}
```

1. `"1. rota compartilhada válida abre snapshot, inclusive vazio, e copia o markdown exato"`: `doc = trickyDoc()`, `url = sharedUrl(server.url, doc)`, conferir que o payload depois de `#/shared/` (8 hex + `-`) contém `+` e `-`; `page.goto(url)`; status `"Link compartilhado"`; clicar `#copy`, aguardar `"Copiado"` e clipboard igual a `doc`; URL inalterada. Depois `page.goto(sharedUrl(server.url, ""))`; status `"Link compartilhado"`; primeira `.cm-line` vazia; `#copy` copia `""`.
2. `"2. editar shared não sincroniza URL; Ctrl+S baixa markdown.md e reload restaura snapshot"`: `doc = "# Original\n\n**forte**"`; abrir URL; focar `.cm-content`, `Control+End`, inserir `" + edit"`; esperar 700 ms e confirmar URL original; `page.waitForEvent("download")` + `Control+S`; `suggestedFilename() === "markdown.md"` e conteúdo `doc + " + edit"`; status contém `"Download iniciado"`; `page.reload()`; primeira linha `# Original`, status `"Link compartilhado"`, URL original.
3. `"3. link truncado/malformado mostra modal e não abre documento parcial"`: gerar URL de `"# Original\n\n**forte**"` e cortar o payload pela metade, preservando o prefixo `#/shared/<8-hex>-`:

```js
const prefixLength = url.indexOf("#/shared/") + "#/shared/".length + 9;
const payload = url.slice(prefixLength);
const bad = url.slice(0, prefixLength) + payload.slice(0, Math.floor(payload.length / 2));
```

`page.goto(bad)`; `#invalid-share-dialog` visível, `h2` `"Link inválido ou truncado"`, `p` `"Não foi possível abrir o documento compartilhado."`, primeira `.cm-line` vazia, `#status` vazio, URL igual a `bad`; clicar `#invalid-share-close` e modal some. Depois `page.goto(server.url + "#/shared/nada")` e modal aparece de novo mantendo a URL.
4. `"4. hashchange/popstate alternam shared e limpam ao voltar para #/"`: a partir de `server.url`, `page.evaluate((hash) => { location.hash = hash; }, new URL(sharedUrl(server.url, "# Um\n\n**a**")).hash)`; primeira linha `# Um`, status `"Link compartilhado"`; repetir com `"# Dois\n\n**b**"` e esperar `# Dois`; `page.goBack()` volta `# Um`; `page.goForward()` volta `# Dois`; `location.hash = "#/"` limpa `.cm-line` e status.

- [ ] **Step 3: Rodar os testes e confirmar falha**

Run: `npx playwright test tests/shared-route.spec.js --reporter=line`
Expected: FAIL porque não há codec/carregamento shared nem diálogo de inválido.

- [ ] **Step 4: Implementar codec, carregamento e diálogo**

Em `index.html`:
- Adicionar `import LZString from "https://esm.sh/lz-string@1.5.0";` após os imports existentes.
- Implementar `textChecksum`, `sharedRouteForText`, `isSharedRoute`, `decodeSharedRoute` conforme Interfaces. `decodeSharedRoute` usa regex `^shared\/([0-9a-f]{8})-([A-Za-z0-9+$-]*)$`, sem `decodeURIComponent` no payload.
- Adicionar o diálogo HTML/CSS e as variáveis `invalidShareDialog`; `openInvalidShare()` faz `showModal()` se fechado; `closeInvalidShare()` fecha; botão `#invalid-share-close` chama `closeInvalidShare()`.
- Extrair `loadEditorDocument` de `applyRouteDocument` e fazer `applySharedDocument` conforme Interfaces.
- `handlePopState`: se `route` for shared, fechar modais e chamar `openSharedRoute(route)`; se não houver rota, além de `resetToEmptyDocument()` e `closeNotFound()`, chamar `closeInvalidShare()`; para local, `closeInvalidShare()` antes de `openRoute(route, token)`. Antes de trocar de rota shared, manter o flush existente se `fileHandle && !readOnly`.
- Startup: `if (isSharedRoute(startupRoute)) openSharedRoute(startupRoute); else if (startupRoute) void openRoute(startupRoute);`.
- No handler global de Escape (que já ignora `unsavedDialog.open || notFoundDialog.open`), incluir `|| invalidShareDialog.open`.

- [ ] **Step 5: Rodar testes alvo e confirmar sucesso**

Run: `npx playwright test tests/shared-route.spec.js tests/local-route.spec.js --reporter=line`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add index.html package.json package-lock.json tests/helpers.js tests/shared-route.spec.js
git commit -m "feat: open shared markdown snapshots from hash routes"
```

---

### Task 3: Botão de avião, geração de link, limites de tamanho, header e offline

**Files:**
- Modify: `index.html` (botão SVG, CSS, diálogo de limite, handler de compartilhar, `fitHeader`, guarda de Escape)
- Create: `tests/share-button.spec.js`
- Modify: `tests/header.spec.js`
- Modify: `tests/doc-count.spec.js`
- Modify: `tests/pwa.spec.js` (novo teste offline shared)

**Interfaces:**
- Consumes: `sharedRouteForText`, `appRouteUrl`, `showWarning`, `downloadCurrent`, `fileName`, `view`, `fitHeader`, `measureHeaderParts`, `copyButtonEl`, `tasksToggle`, `outlineToggle`.
- Produces (DOM): `button#share` com `aria-label="Compartilhar"`, `title="Compartilhar"`, SVG inline de avião de papel, entre `#copy` e `#tasks-toggle`; `dialog#share-limit-dialog` com `button#share-limit-download` e `button#share-limit-cancel`.
- Produces (módulo): `SHARE_WARN_URL_LENGTH = 2000`, `SHARE_MAX_URL_LENGTH = 32000`; `shareButtonEl`, `shareButtonWidth = 28`; `shareLimitDialog`.
- Produces (comportamento): clique em `#share` em HTTP(S) gera URL, copia ou bloqueia conforme limites; `file://` só avisa; download do limite usa `downloadCurrent(fileName || "markdown.md")`.

- [ ] **Step 1: Escrever testes do botão, limites, header e offline e confirmar falha**

Atualizar `tests/header.spec.js`:
- Teste 1: incluir `const share = await page.locator("#share").boundingBox();` no loop de limites e afirmar `copy.x + copy.width <= share.x + 1` e `share.x + share.width <= tasks.x + 1`.
- Teste 2: `const share = await page.locator("#share").boundingBox();`, incluir `share` no loop e afirmar `#share` visível; manter `outlineToggle.x + width <= copy.x + 1` e `copy.x + width <= share.x + 1`, `share.x + width <= tasksToggle.x + 1`.
- Teste 4 (header 48 px): `await expect(page.locator("#share")).toBeHidden();` enquanto só tarefas aparece; após fechar tarefas, `await expect(page.locator("#share")).toBeVisible();`.
- Teste 5: incluir `"share"` na lista de IDs de `visibleControls` (continua `[]`).

Atualizar `tests/doc-count.spec.js`: `children` esperado passa a `["doc-count", "copy", "share", "tasks-toggle"]`.

Criar `tests/share-button.spec.js` com servidor estático sem SW e helpers:

```js
function makeLargeDoc(lines) {
  return Array.from({ length: lines }, (_, i) =>
    "- item " + i + " " + "abcdefghij".split("").map((_, j) =>
      String.fromCharCode(97 + ((i * 31 + j * 17) % 26))).join("")
  ).join("\n");
}
```

Casos:
1. `"1. botão de avião no header copia link do conteúdo atual"`: viewport 1000×800, `page.goto(server.url)`; `#share` visível, papel `getByRole("button", { name: "Compartilhar" })`, `title="Compartilhar"`, contém `svg` com path; caixa 28×28 dentro do header (`y >= 0`, `y + height <= 48`); ordem `copy.x + width <= share.x` e `share.x + width <= tasksToggle.x`; digitar `doc1 = "# Título\n\n**forte**"`, clicar `#share`; status `"Link copiado"`; clipboard igual a `sharedUrl(server.url, doc1)`; URL da página continua `server.url`. Trocar para `doc2 = "# Outro\n\n- [x] ok"`, clicar de novo; clipboard igual a `sharedUrl(server.url, doc2)` e status `"Link copiado"`.
2. `"2. link entre 2.001 e 32.000 copia com aviso de link longo"`: `doc = makeLargeDoc(500)`; `expected = sharedUrl(server.url, doc)`; afirmar `expected.length > 2000 && expected.length <= 32000`; digitar doc; clicar `#share`; status `"Link copiado · pode falhar em alguns apps"`; clipboard `expected`.
3. `"3. link acima de 32.000 não copia, abre modal e Baixar .md baixa o markdown"`: `doc = makeLargeDoc(6000)`; `expected.length > 32000`; gravar `"SENTINEL"` no clipboard; digitar doc; clicar `#share`; `#share-limit-dialog` visível com `h2` `"Documento grande demais para link"` e texto exato do Global Constraints; clipboard continua `"SENTINEL"`; clicar `#share-limit-cancel` e modal some sem download; clicar `#share` de novo, aguardar `page.waitForEvent("download")` e clicar `#share-limit-download`; `suggestedFilename() === "markdown.md"`, conteúdo do arquivo igual a `doc`, status `"Download iniciado"`, modal fechado.
4. `"4. falha ao copiar link avisa"`: sobrescrever `navigator.clipboard.writeText` com `Object.defineProperty(... value: () => Promise.reject(new Error("denied")), configurable: true)`; clicar `#share`; status `"Não foi possível copiar o link"`.
5. `"5. file:// recusa compartilhar por link sem tocar no clipboard"`: `openEditor(page)`, `replaceDoc(page, "# Offline")`; contador em `Object.defineProperty(navigator.clipboard, "writeText", { value: async () => { window.__shareWrites++; }, configurable: true })`; clicar `#share`; status `"Compartilhar link requer abrir o editor por HTTP(S)"`; `window.__shareWrites === 0`; URL continua `fileUrl`; nenhum diálogo aberto.

Acrescentar em `tests/pwa.spec.js` (importar `sharedUrl` de `./helpers.js`):

```js
test("7. rota compartilhada recarrega offline com LZ-string do cache", async ({ page, context }) => {
  test.setTimeout(90000);
  const errors = collectErrors(page);
  const server = await startStaticServer();
  const doc = "# Offline\n\n**forte**\n\nfim";
  const url = sharedUrl(server.url, doc);
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await page.evaluate((hash) => { location.hash = hash; }, new URL(url).hash);
    await expect(page.locator("#status")).toHaveText("Link compartilhado");
    await context.setOffline(true);
    await page.reload({ timeout: 30000 });
    await expect(page.locator(".cm-content")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#status")).toHaveText("Link compartilhado", { timeout: 30000 });
    await expect(page.locator(".cm-line").first()).toHaveText("# Offline");
    await expect(page.locator(".cm-strong")).toHaveText("forte", { timeout: 15000 });
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false).catch(() => {});
    await server.close();
  }
});
```

Run: `npx playwright test tests/share-button.spec.js tests/header.spec.js tests/doc-count.spec.js tests/pwa.spec.js --reporter=line`
Expected: FAIL por ausência do botão/diálogo/ajustes de header.

- [ ] **Step 2: Implementar botão, diálogo, handler e header**

Em `index.html`:
- HTML do `#top-right`: inserir `#share` entre `#copy` e `#tasks-toggle` com SVG inline de avião de papel em traço (`viewBox="0 0 16 16"`, `width="16"`, `height="16"`, `aria-hidden="true"`, `focusable="false"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.5"`, `stroke-linecap="round"`, `stroke-linejoin="round"`; path do corpo `M14.5 1.5 7.2 14.2 6 8.6 1.5 7.3Z` e dobra `M6 8.6 14.5 1.5`).
- CSS: fazer `#share` compartilhar as regras de dimensão/estilo/hover/focus-visible de `#outline-toggle`/`#tasks-toggle` (28×28, borda, radius 6, background var, cor var, cursor pointer, inline-flex centralizado).
- HTML/CSS do `#share-limit-dialog` conforme Global Constraints, com ações alinhadas à direita como os outros diálogos; incluir o diálogo nas regras de `#unsaved-dialog, #not-found-dialog` e variável `shareLimitDialog`.
- Constantes `SHARE_WARN_URL_LENGTH = 2000` e `SHARE_MAX_URL_LENGTH = 32000`.
- Handler de `#share`: guarda `sharing`; se protocolo não for `http:`/`https:`, `showWarning("Compartilhar link requer abrir o editor por HTTP(S)")` e retorna; monta `url = appRouteUrl(sharedRouteForText(view.state.doc.toString()))`; se `url.length > SHARE_MAX_URL_LENGTH`, abre `shareLimitDialog` sem tocar no clipboard e retorna; tenta `await navigator.clipboard.writeText(url)`; em falha `showWarning("Não foi possível copiar o link")`; em sucesso `showWarning(url.length > SHARE_WARN_URL_LENGTH ? "Link copiado · pode falhar em alguns apps" : "Link copiado")`; `finally` libera `sharing`.
- `#share-limit-cancel` fecha o diálogo; `#share-limit-download` fecha, chama `downloadCurrent(fileName || "markdown.md")` e `showWarning("Download iniciado")`.
- Guarda de Escape: incluir `|| shareLimitDialog.open` junto dos outros diálogos.
- Header: adicionar `const shareButtonEl = document.getElementById("share");` e `let shareButtonWidth = 28;`. Em `measureHeaderParts`, medir `shareButtonWidth` quando `display !== "none"`.
- Em `fitHeader`, substituir cálculos por (medidas em px, `headerWidth` já calculado):
  - `shareMinWidth = compact ? 8 + 4 + outlineToggleWidth + shareButtonWidth + 8 + tasksToggleWidth : 0`
  - `showShare = !compact || headerWidth >= shareMinWidth`; `shareButtonEl.style.display = showShare ? "" : "none"`
  - `showDocCount`: usar `minWidth = 52 + 160 + 8 + docCountWidth + 8 + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth + 16` (mesma condição `!compact && vw >= minWidth && headerWidth >= minWidth`)
  - `copyMinWidth = compact ? 8 + 4 + outlineToggleWidth + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth : outlineToggleWidth + 28 + 12 + 12 + copyWidth + 8 + shareButtonWidth + 8 + tasksToggleWidth`
  - `copyButtonEl.style.display = showShare && headerWidth >= copyMinWidth ? "" : "none"`.

- [ ] **Step 3: Rodar testes alvo e confirmar sucesso**

Run: `npx playwright test tests/share-button.spec.js tests/shared-route.spec.js tests/local-route.spec.js tests/header.spec.js tests/doc-count.spec.js tests/tasks.spec.js tests/pwa.spec.js --reporter=line`
Expected: PASS.

- [ ] **Step 4: Rodar a suíte completa**

Run: `npm test -- --reporter=line`
Expected: todos os testes PASS, sem regressão de layout, outline, tarefas, save, mermaid ou file drop.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/share-button.spec.js tests/header.spec.js tests/doc-count.spec.js tests/pwa.spec.js
git commit -m "feat: add airplane share button with link length fallback"
```
