# Editor embutível e persistência plugável — design

## Intenção

Permitir montar o editor dentro de outra aplicação (issue #11) sem editar arquivos internos, com persistência substituível, sem sequestrar URL/hash nem registrar PWA, mantendo o app standalone e a suíte E2E atuais funcionando.

## Decisões

- **Entrada do host:** `package.json` `exports` apontando para o source ESM (`./app` → `src/app/index.js`, `./storage` → `src/domains/files/persistence.js`, `./storage/local` → `src/domains/files/local-persistence.js`). Consumidor Vite resolve; sem build de biblioteca separado. `mountMarkdownEditor` importa a persistência padrão por self-reference `markdown-editor/storage/local`, então alias de build ou injeção explícita trocam a implementação sem tocar no editor.
- **Instância única:** um editor montado por página. `mountMarkdownEditor(container, options)` lança erro se já houver instância ativa; `destroy()` limpa DOM, listeners, timers e view para permitir nova montagem.
- **Markup:** templates viram string JS em `src/app/template.js`, injetada pelo mount. `index.html` vira shell mínimo do standalone; `build/include-html.js`, plugin `includeHtml` e partials `.html` são removidos.
- **Escopo:** raiz é o container do mount com classe `.md-editor`. Tokens CSS, seletores e estado (`data-layout`, classes `outline-open`, `tasks-open`, `resizing`) ficam nessa raiz; `position: fixed` vira `absolute` e medidas usam largura da raiz. No standalone o container é `document.body`, preservando `body[data-layout]` e classes esperadas pelos testes. Variáveis `--outline-w`/`--tasks-w` continuam em `document.documentElement` quando a raiz é `body`.
- **Persistência:** contrato único `open`, `create`, `save`, `remove`, `importLocalFile` com implementação local (File System Access + IndexedDB) mantendo o comportamento atual. Estado troca `fileHandle` por `docId`; autosave chama `persistence.save(doc, text)`. Persistência nunca escreve URL/history.
- **Roteamento:** só no boot standalone (`src/app/standalone-routes.js`). O mount não registra `popstate`/`hashchange`, não lê `?file`/pathname e não escreve hash. Drop/locate não alteram URL; o standalone escuta `document-open` e sincroniza `#/<id>` quando `doc.id` existe e protocolo é HTTP(S).
- **Compartilhar:** botão de share só habilitado no standalone (`shareLinks: true`); no modo montado fica oculto.
- **PWA e `<base>`:** `pwa.js` só é importado por `src/app/main.js`; o script inline de `<base>` permanece apenas em `index.html` (shell standalone). Nada disso entra no mount.
- **Eventos:** `document-change` (`{ text }`), `document-open` (`{ document: { id, name, readOnly } }`), `save-status` (`{ status: "saving"|"saved"|"failed"|"readonly"|string, name }`).
- **Slot:** `<div data-editor-slot="topbar"></div>` vazio na barra superior, documentado no README.
- **Testes:** fixture `tests/fixtures/embed.html` + `embed.js` servida por Vite dev server programático em `tests/mounted.spec.js`; imports por self-reference provam os exports. Suíte standalone existente permanece sem alterações de expectativa.

## Abordagens descartadas

- Lib build separado (Vite lib mode): duplica pipeline e CSS para um pacote privado consumido localmente.
- Manter includes e exigir markup no host: contraria o pedido de remover dependência de `index.html` + includes.

## Fora de escopo

Múltiplas instâncias simultâneas, editor de rotas no host, persistência remota embutida, mudanças visuais.
