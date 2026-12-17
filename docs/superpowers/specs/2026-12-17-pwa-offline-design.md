# PWA instalável com funcionamento offline — Design

## Intenção e por quê

Transformar o `index.html` único em um PWA instalável (janela standalone, ícone no sistema) que continua funcionando **offline** depois de carregado uma vez online. O app é usado online via HTTPS; o `index.html` continua autocontido na lógica e operável sozinho via `file://`, mas instalação/offline passam a exigir a pasta com manifest, service worker e ícones.

## Abordagens

1. **PWA estático com SW próprio (escolhida):** `index.html` + `manifest.webmanifest` + `sw.js` + `icons/`. O service worker precacheia o shell e usa cache-first para os CDNs fixos (`esm.sh`, `cdn.jsdelivr.net`), network-first para navegação (atualização online) com fallback offline para o `index.html` em cache. Um reload único após o SW assumir o controle garante que os imports ES module do CodeMirror passem pelo SW e sejam cacheados na primeira visita.
2. Só manifest/ícones sem SW: instalável em Chromium mas sem offline; rejeitado (requisito explícito offline).
3. Vendorizar CodeMirror/Mermaid locais: offline determinístico desde a 1ª visita, porém aumenta o pacote e abandona CDN; adiado (pode ser evolução futura). O SW já cacheia tudo que foi usado online.

## Arquivos e manifest

```
index.html (modificado)
manifest.webmanifest
sw.js
icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
tests/pwa.spec.js, tests/pwa-server.js
```

- `manifest.webmanifest` (JSON, caminhos relativos para funcionar em subpasta, ex.: GitHub Pages `/markdown-editor/`):
  - `id: "./"`, `name: "Markdown Editor"`, `short_name: "Markdown"`, `description: "Editor markdown leve com preview ao vivo para GitHub Issues"`, `lang: "pt-BR"`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, `background_color: "#fffdf7"`, `theme_color: "#1e1e1e"`.
  - `icons`: `icons/icon-192.png` (192x192, any), `icons/icon-512.png` (512x512, any), `icons/icon-maskable-512.png` (512x512, maskable).
- `icons/`: PNGs válidos. Identidade Notepad/tema: fundo full-bleed `#fffdf7`, glifo escuro `#1f2328` (página/linhas de texto) com acento `#0969da`; maskable com a arte dentro da zona segura central (~80%, sem cortes em máscara circular); apple-touch 180x180 mesmo tema. Gerar via screenshot de SVG autoral (Playwright), sem dependência nova; arquivos binários commitados.
- `index.html` `<head>`: `<link rel="manifest" href="./manifest.webmanifest">`, `<link rel="icon" type="image/png" href="./icons/icon-192.png">`, `<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">`, `theme-color` claro `#fffdf7` e escuro `#1e1e1e` via `media="(prefers-color-scheme: ...)"`, `mobile-web-app-capable=yes`, `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-title="Markdown"`.

## Service worker (`sw.js`)

- Constantes: `CACHE_PREFIX = "markdown-editor-"`, `CACHE_NAME = CACHE_PREFIX + "v1"`; `APP_SHELL` com `"./"`, `"./index.html"`, `"./manifest.webmanifest"`, `"./icons/icon-192.png"`, `"./icons/icon-512.png"`, `"./icons/icon-maskable-512.png"`, `"./icons/apple-touch-icon.png"` (URLs resolvidas contra a localização do SW, funcionando em subpasta).
- `install`: `cache.addAll(APP_SHELL)`, depois `self.skipWaiting()`.
- `activate`: apagar caches cujo nome começa com `CACHE_PREFIX` e difere de `CACHE_NAME`; `self.clients.claim()`.
- `fetch` (somente `GET`; resto retorna sem interceptar):
  - Requisições fora da origem e fora dos hosts permitidos (`url.hostname === "esm.sh"` ou `"cdn.jsdelivr.net"`) não são interceptadas (imagens do documento, links etc. seguem normais).
  - **Navegação same-origin (`request.mode === "navigate"`):** network-first; se `res.ok`, grava clone no cache (`cache.put`); em falha de rede, responde do cache: `caches.match(request)` ou `caches.match(new URL("./index.html", self.registration.scope).href)`.
  - **Outros same-origin (manifest, ícones, sw):** cache-first; miss → fetch; se ok, `cache.put` e devolve.
  - **CDN permitido (`esm.sh`, `cdn.jsdelivr.net`):** cache-first; miss → fetch; se `res.ok`, `cache.put` (clone) e devolve; erro de rede → tenta `caches.match(request)` e, se não houver, deixa rejeitar (o app já trata falha do Mermaid com fallback; CodeMirror precisa ter sido aquecido). A gravação no cache é aguardada antes de entregar a resposta, para o cache estar completo quando a página terminar de carregar.
- Nunca intercepta POST/PUT, nem requests fora dos hosts permitidos; não guarda respostas não-ok/206.

## Registro e primeiro carregamento (index.html)

- Script clássico inline (antes do module) apenas quando `"serviceWorker" in navigator` e `location.protocol` é `http:` ou `https:` (em `file://` nada acontece, sem erros):
  - `const hadController = Boolean(navigator.serviceWorker.controller);`
  - `navigator.serviceWorker.addEventListener("controllerchange", ...)`: se `hadController` falso e `sessionStorage` ainda não marcou `"pwa-reloaded"`, marca e chama `location.reload()` (reload único para o SW assumir e cachear os imports do CodeMirror; com controlador existente/atualizações não recarrega; sem loop).
  - `navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {})`.
- Após o primeiro reload controlado, todos os módulos do esm.sh usados no boot são cacheados; Mermaid entra no cache conforme é usado (primeiro diagrama renderizado online); sem uso prévio, offline cai no bloco de código fallback já existente.

## Comportamento/limites

- Instalável em Chrome/Edge desktop/Android (HTTPS + manifest/ícones/standalone; critérios atuais não exigem SW para instalar, mas o SW é necessário para offline). iOS/Safari: adicionar à tela inicial usa manifest + apple-touch-icon; FSA continua indisponível (somente leitura), como hoje. Firefox desktop não instala standalone.
- Offline após 1 visita online + reload controlado: editor carrega, digita, preview (alertas, markdown), tarefas, copiar funcionam; drop/autosave FSA continua igual quando o navegador suporta; Mermaid offline funciona para diagramas cujo código/tipo já foi renderizado online (chunks no cache) e cai no fallback para tipos/chunks nunca vistos.
- Deploy em HTTPS (localhost incluído como contexto seguro); funciona em subpasta com caminhos relativos. Atualização do `index.html`/SW: bump de versão de cache ao mudar assets; navegação online busca versão nova; SW novo ativa com `skipWaiting`.
- Nenhuma mudança no comportamento de edição/cópia/desenho/autosave/drop/Ctrl+S/alertas/Mermaid além do registro do SW/reload único; `file://` continua sem service worker.
- Fora de escopo: offline de Mermaid nunca carregado, cache de imagens remotas do documento, sincronização em nuvem, background sync, notificações, share target, atalhos de app, modo somente offline de primeira visita.

## Decisões deixadas ao construtor

- Desenho exato do glifo/ícones e método de geração dos PNGs; detalhes de implementação do `sw.js` (helpers internos) e do snippet de registro; se necessário usar `waitUntil`/async IIFE para aguardar `cache.put` antes da resposta.
- Estratégia do teste offline de Mermaid (CDN real) — se a rede tornar o teste instável, manter timeout generoso e reportar; não enfraquecer os testes de offline do editor.
