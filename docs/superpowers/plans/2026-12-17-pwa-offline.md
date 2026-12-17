# PWA instalável + offline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tornar o editor um PWA instalável (`display: standalone`) que continua funcionando offline após a primeira visita online (shell + CodeMirror esm.sh + Mermaid já usado em cache), mantendo `index.html` operável via `file://` e os 148 testes atuais passando.

**Architecture:** Adicionar `manifest.webmanifest`, `sw.js`, 4 ícones PNG e tags/registro no `index.html`. O service worker precacheia o shell, usa network-first para navegação com fallback offline para o `index.html` em cache e cache-first para `esm.sh`/`cdn.jsdelivr.net` (gravação aguardada antes da resposta). Um script clássico registra o SW apenas em `http(s)` e recarrega uma única vez quando o SW assume o controle pela primeira vez, garantindo que os imports do CodeMirror passem pelo SW e fiquem em cache.

**Tech Stack:** `index.html` (HTML/CSS/JS inline), `manifest.webmanifest`, `sw.js` (Service Worker API), PNGs estáticos; testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`), sem novos pacotes npm.

**Spec:** `docs/superpowers/specs/2026-12-17-pwa-offline-design.md`

## Global Constraints

- `index.html` continua autocontido (CSS inline `<style>`, um `<script type="module">` inline) e deve funcionar em `file://` sem service worker/manifest carregado e sem erros de console/página nos testes atuais; nenhuma mudança de comportamento de edição/preview/cópia/drop/autosave/Ctrl+S/alertas/Mermaid/contadores/drawers/foco.
- Novos arquivos: `manifest.webmanifest`, `sw.js`, `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`, `icons/apple-touch-icon.png`, `tests/pwa-server.js`, `tests/pwa.spec.js`. Sem dependências npm novas; sem build.
- **Manifest exato (JSON):**
  ```json
  {
    "id": "./",
    "name": "Markdown Editor",
    "short_name": "Markdown",
    "description": "Editor markdown leve com preview ao vivo para GitHub Issues",
    "lang": "pt-BR",
    "start_url": "./",
    "scope": "./",
    "display": "standalone",
    "background_color": "#fffdf7",
    "theme_color": "#1e1e1e",
    "icons": [
      { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
      { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
      { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
    ]
  }
  ```
- **Ícones PNG válidos:** assinatura PNG `89 50 4E 47 0D 0A 1A 0A`; dimensões reais 192×192, 512×512, 512×512, 180×180 (apple-touch). Tema Notepad: fundo full-bleed `#fffdf7`, glifo escuro `#1f2328` (página/linhas) com acento `#0969da`; maskable com arte dentro da zona segura central (~80%); gerar via screenshot de SVG autoral com Playwright (script temporário; não commitar gerador) e commitar somente os PNGs.
- **`index.html` `<head>`:** adicionar `<link rel="manifest" href="./manifest.webmanifest">`, `<link rel="icon" type="image/png" href="./icons/icon-192.png">`, `<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">`, `<meta name="theme-color" content="#fffdf7" media="(prefers-color-scheme: light)">`, `<meta name="theme-color" content="#1e1e1e" media="(prefers-color-scheme: dark)">`, `<meta name="mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-title" content="Markdown">`. Caminhos relativos `./`.
- **Registro (script clássico inline, antes do `<script type="module">`):**
  ```
  if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) return;
      try {
        if (sessionStorage.getItem("pwa-reloaded")) return;
        sessionStorage.setItem("pwa-reloaded", "1");
      } catch { return; }
      location.reload();
    });
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  ```
  (Em `file://` nada roda; reload único só na primeira ativação sem controller; sem loop em updates; `sessionStorage` indisponível é tratado.)
- **`sw.js`:** `CACHE_PREFIX = "markdown-editor-"`, `CACHE_NAME = CACHE_PREFIX + "v1"`; `APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"]` (URLs relativas ao SW → funciona em subpasta). `install`: `cache.addAll(APP_SHELL)` e `self.skipWaiting()` (aguardar ambos). `activate`: apagar caches com prefixo `CACHE_PREFIX` ≠ `CACHE_NAME`, `self.clients.claim()`.
  - `fetch`: só `GET`; `url = new URL(request.url)`; sameOrigin=`url.origin === self.location.origin`; allowedCdn=`url.hostname === "esm.sh" || url.hostname === "cdn.jsdelivr.net"`; se nem sameOrigin nem allowedCdn → return sem `respondWith`.
    - `request.mode === "navigate"` (same-origin): network-first; `fetch(request)`; se `res.ok`, `cache.put(request, res.clone())` (aguardado, ex. `event.waitUntil` ou helper async antes de devolver? pode devolver após await do put para garantia); catch → `caches.match(request)` ou `caches.match(new URL("./index.html", self.registration.scope).href)`; se ambos ausentes, deixe o erro propagar.
    - Same-origin não-navegação: cache-first; miss → fetch; se ok, `cache.put` (aguardado) e devolve; falha → tenta cache; sem resposta, erro natural.
    - CDN permitido: cache-first; hit → devolve; miss → fetch; se `res.ok` (`!res.redirected`? ok básico) `cache.put(request, res.clone())` aguardado antes de devolver `res`; catch → `caches.match(request)` e, se ausente, rejeitar (app já trata Mermaid; navegador registra network error se offline sem cache — não usar esse caso em teste offline de core).
  - Não cachear métodos != GET, respostas `!res.ok`/206, nem hosts fora de same-origin/esm.sh/cdn.jsdelivr.net. Não interceptar URLs `chrome-extension:`/outros esquemas (fetch de página só http(s)/data; ignorar não-http(s)).
- **Testes:** `tests/pwa-server.js` exporta `startStaticServer()` (ou similar): `http.createServer` em `127.0.0.1` porta 0 servindo o repo sob o prefixo `/app/` (ex.: `/app/index.html`, `/app/sw.js`, `/app/manifest.webmanifest`, `/app/icons/...`; bloqueia travessia; MIME: `.html` `text/html; charset=utf-8`, `.js` `text/javascript; charset=utf-8`, `.webmanifest` `application/manifest+json; charset=utf-8`, `.png` `image/png`; 404 demais), retorna `{ url, close }`. Servidor fechado em `finally`. Testes `tests/pwa.spec.js` (5 testes) com Edge, `channel:"msedge"`, cada um coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`; saída pristine. `file://` e offline usam `openEditor`/`replaceDoc`/`readClipboard` helpers atuais; para copiar offline use `#copy` button + readClipboard (clipboard permissions continuam no config).
  1. **Manifest, ícones e tags estáticas:** ler `manifest.webmanifest` (fs ou `page.request`/`fetch`), validar JSON exatamente com os campos/valores acima e array de icons (ordem/tipos/purposes/src); para cada icon + apple-touch: arquivo existe em `icons/`, primeiros 8 bytes assinatura PNG, largura/altura big-endian nos bytes 16–23 iguais a 192/512/512/180; ler `index.html` e conferir as tags `<link rel="manifest"...>`, apple-touch-icon, icon, theme-color light/dark, mobile/apple-capable/title e o trecho de registro (`navigator.serviceWorker.register("./sw.js")`, guarda de protocolo http/https, reload único via controllerchange/sessionStorage).
  2. **SW registra/controla e cacheia shell em subpasta:** subir `startStaticServer()`, viewport 1000×800; `page.goto("http://127.0.0.1:PORT/app/index.html")`; aguardar o SW ficar pronto e a página controlada (primeiro load pode recarregar sozinho — usar poll/espera robusta: `page.waitForFunction(() => navigator.serviceWorker?.controller)` com retry em caso de reload/navegação, e então `.cm-content` visível); verificar `navigator.serviceWorker.controller.scriptURL` termina `/app/sw.js`, `registration.scope` termina `/app/`; `caches.keys()` contém `"markdown-editor-v1"`; abrir cache e conferir que `cache.keys()` inclui URLs terminando `/app/`, `/app/index.html`, `/app/manifest.webmanifest`, `/app/icons/icon-192.png`, `/app/icons/icon-512.png`, `/app/icons/icon-maskable-512.png`, `/app/icons/apple-touch-icon.png`; app funcional (digitar via clique + insertText markdown, copiar `#copy` exato); sem erros. Fechar servidor em finally.
  3. **Offline após 1ª visita controlada (editor):** servidor; primeiro carregar e aguardar SW controlar/recarregar; confirmar `.cm-content` e CodeMirror funcionando online (ex.: digitar `# Online` e checar `.cm-line.cm-heading` renderizada/título sem `#` após mover cursor para sentinela); `await context.setOffline(true)`; `await page.reload()`; aguardar `.cm-content` visível; `replaceDoc(page, "# Offline\n\n**forte**\n\n- [ ] tarefa\n\nfim")` (foca/edita), `Control+End` cursor em `fim` → heading `Offline` renderizado (sem `#`), `.cm-strong` "forte" sem `**`, task checkbox presente; copiar via `#copy` + `readClipboard` igual ao texto exato; `navigator.onLine === false`; sem erros (servidor pode ficar ligado para garantir que é cache/SW e não rede; offline bloqueia). Em `finally` `setOffline(false)` e fechar servidor.
  4. **Offline Mermaid previamente renderizado:** servidor sem rota stub; carregar online, aguardar controlado/recarregado; `replaceDoc` com ```mermaid\ngraph TD\n  A[Inicio] --> B[Fim]\n```\n\nfim, `Control+End`, aguardar `.cm-mermaid-block svg` real (timeout 30000) — populará cache do jsDelivr; verificar svg tem texto Inicio/Fim; `context.setOffline(true)`; `page.reload()`; aguardar `.cm-content`; `replaceDoc` mesmo doc mermaid + `fim`, `Control+End`; aguardar `.cm-mermaid-block svg` (timeout 15000) — deve vir do cache do SW sem rede; svg visível com texto; cópia exata; sem erros; finally offline false + close.
  5. **`file://` não registra SW e segue funcionando:** `openEditor(page)` (file://); verificar `navigator.serviceWorker` ausente ou `controller === null` e `getRegistrations()` vazio (se API disponível; chamar com guard); digitar markdown, mover cursor para sentinela, checar preview/cópia exata e botão; sem erros. (Também garante que link de manifest/ícones no `index.html` não geram erro de console em `file://`; se o Chromium logar erro de manifest em file://, reportar e resolver sem perder as tags estáticas — ex.: avaliar; não mascarar erros.)
- Rodar suíte completa: 148 atuais + 5 novos = 153; nenhum teste existente alterado. `node --check sw.js` (ou sintaxe válida) e servir estático em subpasta. Não commitar `.superpowers/`.

## Review Focus

1. **Instalabilidade:** manifest JSON válido com campos/ícones exigidos (192/512/any, maskable, apple 180), PNGs reais e tags `<head>` corretas/relativas; funciona em subpasta; tema claro/escuro nos theme-color; sem quebrar `file://`. Cobertura: Task 1 teste 1 e 5.
2. **Registro/controle do SW sem loop:** somente http(s), sem erro em file://, `hadController` + `sessionStorage` garantem reload exato uma vez na primeira ativação; cargas seguintes e updates (`skipWaiting`/`controllerchange` com hadController) não recarregam; `sw.js` na raiz/escopo relativo `./`. Cobertura: testes 2, 5.
3. **Cache do shell + CDN:** APP_SHELL completo em subpasta; network-first de navegação com fallback offline; cache-first de esm.sh/jsdelivr aguardando `cache.put` antes de responder; só GET; hosts permitidos; não intercepta outros hosts; sem cachear respostas ruins; activate limpa caches antigos do prefixo e clients.claim. Cobertura: testes 2, 3, 4.
4. **Offline real:** após 1ª visita controlada, reload offline carrega HTML+CodeMirror+estilos do cache, digitação/preview/cópia exatos, sem console/page errors; Mermaid previamente renderizado funciona offline via cache das chunks jsdelivr; offline sem cache do Mermaid não é exigido (fallback existente). Cobertura: testes 3 e 4.
5. **Regressão:** 148 testes anteriores (incluindo file://, CDN esm.sh/jsdelivr, alertas/Mermaid, drawers, drop/autosave, Ctrl+S) continuam verdes sem mudanças; nenhum comportamento do app alterado além do registro/reload inicial; performance/console limpos. Cobertura: suíte completa.

---

### Task 1: PWA instalável e offline (manifest, ícones, service worker, registro, testes)

**Files:**
- Create: `manifest.webmanifest`
- Create: `sw.js`
- Create: `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`, `icons/apple-touch-icon.png`
- Modify: `index.html` (apenas `<head>` e script clássico de registro antes do module)
- Create: `tests/pwa-server.js`
- Create: `tests/pwa.spec.js`

**Interfaces:**
- Consumes: `tests/helpers.js` (`openEditor`, `replaceDoc`, `readClipboard`, `fileUrl`), app atual em `index.html`, CDNs fixos `https://esm.sh/...` e `https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs` (chunks jsdelivr).
- Produces:
  - `manifest.webmanifest` e PNGs conforme Global Constraints.
  - `sw.js` implementando cache/shell/fetch descritos.
  - `index.html`: links/metas no `<head>` e `<script>` clássico de registro/reload único antes do `<script type="module">`.
  - `tests/pwa-server.js`: `export async function startStaticServer(): Promise<{ url: string, close: () => Promise<void> }>` (porta 0, `/app/` mapeando para a raiz do repo; `url = "http://127.0.0.1:<port>/app/index.html"`; MIME corretos; sem cache HTTP nos assets para facilitar testes; 404 fora de `/app/`).
  - `tests/pwa.spec.js`: 5 testes (1 manifest/ícones/tags; 2 SW controla/cacheia subpasta; 3 offline editor; 4 offline Mermaid; 5 file:// sem SW) com `collectErrors` local e `expect(errors).toEqual([])`.
- PNGs: gerar com script temporário Playwright (página com SVG autoral; screenshot em 192/512/512/180) — não commitar script gerador; conferir dimensões/assinatura com bytes.

- [ ] **Step 1: Escrever `tests/pwa-server.js` e os 5 testes falhando em `tests/pwa.spec.js`**

Implementar os testes exatamente conforme Global Constraints (1–5): manifest/ícones/dimensões/tags; SW registra/controla em `/app/`, cache keys; offline editor após reload controlado; offline Mermaid previamente renderizado; file:// sem SW. Usar `test.setTimeout` generoso nos testes 2–4 (ex.: 60_000/120_000) e timeouts de poll adequados; garantir `context.setOffline(false)` e `server.close()` em `finally`. Coletar `pageerror` + `console` error em todos e assertar `[]`.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/pwa.spec.js --reporter=line`
Expected: FAIL (sem manifest/sw/ícones/registro; asserts de arquivos/SW falham).

- [ ] **Step 3: Implementar PWA**

- Criar `manifest.webmanifest` exato; gerar e commitar os 4 PNGs em `icons/` (script temporário Playwright + SVG; verificar com leitura de bytes/dimensões; nada de pacote novo).
- Criar `sw.js` (CACHE_PREFIX/NAME/APP_SHELL, install addAll+skipWaiting, activate cleanup+claim, fetch GET com regras network-first/cache-first/guardas/CDN, aguardando cache.put antes de responder). Testar sintaxe (`node --check sw.js`).
- Editar `index.html`: adicionar tags/head e script clássico de registro/reload único antes do `<script type="module">` (manter HTML/CSS/JS do app intactos). Atenção: não quebrar file://; se o `<link rel="manifest">` causar erro de console em file://, avaliar e reportar (não silenciar erros nos testes).
- Implementar `tests/pwa-server.js` estático com MIME/traversal/subpasta.
- Ajustar quaisquer detalhes de SW/registro/cache que os testes offline revelarem (ex.: se `fetch` network-first de navegação precisar cachear `./` e `./index.html`; se controller/reload precisar de espera; se chunk do Mermaid não for cacheado por causa de header/URL). Não alterar testes existentes.

- [ ] **Step 4: Rodar focado e suíte completa**

Run: `npx playwright test tests/pwa.spec.js --reporter=line`
Expected: PASS 5/5.
Run: `npx playwright test --reporter=line` (pode demorar ~4–6 min; CDN necessária para esm.sh e smoke/offline Mermaid)
Expected: PASS 153 (148 existentes + 5 novos), saída pristine; nenhum teste existente modificado. Se flake pré-existente de timing (drawer-resize/autosave) aparecer, isolar/rerun e reportar.

- [ ] **Step 5: Commit**

```bash
git add index.html manifest.webmanifest sw.js icons/icon-192.png icons/icon-512.png icons/icon-maskable-512.png icons/apple-touch-icon.png tests/pwa-server.js tests/pwa.spec.js
git commit -m "feat: add installable PWA manifest, service worker and offline caching"
```
