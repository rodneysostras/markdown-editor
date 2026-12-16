# Drop de arquivo com salvamento automático — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soltar um `.md`/`.markdown` na página abre o arquivo no editor e cada alteração é gravada de volta nele automaticamente; se houver conteúdo sem arquivo gravável vinculado, pergunta antes se o usuário quer salvar (download) ou descartar.

**Architecture:** Continua um `index.html` único. O drop captura `FileSystemFileHandle` (File System Access API, Chrome/Edge) e guarda o handle em memória; um grava-loop com debounce de 500 ms escreve o documento inteiro via `createWritable()`. Sem FSA, abre em somente leitura via `File`. O editor é resetado com `EditorState.create` (histórico limpo) ao abrir arquivo.

**Tech Stack:** HTML/CSS/JS inline em `index.html`; imports CodeMirror 6 já fixados via esm.sh (adicionar `EditorState` de `@codemirror/state@6.7.6`); testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-16-drop-file-autosave-design.md`

## Global Constraints

- App único `index.html` (CSS inline, um `<script type="module">` inline); sem build/bundler; sem dependência nova; imports só esm.sh com versões já fixadas (`state@6.7.6`, `view@6.44.3`, `commands@6.11.2`, `language@6.13.1`, `lang-markdown@6.5.3`).
- Markdown é a fonte; preview e cópia existentes não mudam de comportamento; 35 testes atuais devem continuar passando.
- Texto de arquivo aberto normaliza quebras: `text.replace(/\r\n?/g, "\n")`; toda gravação envia `view.state.doc.toString()` (LF).
- O listener de drop só age quando `dataTransfer.types` inclui `"Files"`; `dragover` só faz `preventDefault()` nesse caso (drag de texto/URL segue normal). No `drop` de arquivo, `preventDefault()` é chamado de forma síncrona antes de qualquer `await`, e `item.getAsFileSystemHandle()` é chamado sincronamente para todos os itens antes de qualquer `await`.
- Drop é serializado por um flag `dropBusy`: drop novo enquanto um pipeline está em andamento (inclusive diálogo aberto) é ignorado.
- Textos exatos: avisos `"Solte um arquivo por vez"`, `"Só arquivos .md ou .markdown"`, `"Permissão para salvar negada"`, `"Não foi possível abrir o arquivo"`; diálogo título `"Salvar o conteúdo atual?"`, texto `"O conteúdo atual não está salvo em nenhum arquivo."`, botões `"Salvar"` e `"Descartar"`; status `<nome> · Salvando…` (U+2026), `<nome> · Salvo`, `<nome> · Falha ao salvar`, `<nome> · Somente leitura` (`·` = U+00B7 cercado de espaços).
- Avisos ficam 3 s no status e depois o status volta ao estado normal (ou vazio). Erros de status/avisos são escritos com `textContent` (nunca `innerHTML` com nome de arquivo/conteúdo).
- Detecta FSA com `typeof item.getAsFileSystemHandle === "function"`. Sem FSA: abre via `File` em somente leitura (`fileHandle = null`, `readOnly = true`, `fileName = file.name`), nunca tenta gravar.
- Extensões aceitas: `/\.(md|markdown)$/i`. Pasta/`kind !== "file"` conta como não-markdown.
- Sem persistência de handle (sem localStorage/IndexedDB).
- Testes com Edge do sistema; injeção de fake handle só nos testes, via override de `DataTransferItem.prototype.getAsFileSystemHandle`; nenhum erro de console/página; output pristine. Não commitar `.superpowers/`.
- Abrir arquivo: `view.setState(EditorState.create({ doc: textoNormalizado, extensions: editorExtensions }))` com `openingFile = true` em volta (limpa histórico e impede auto-save da transação de abertura). `Ctrl+Z` depois de abrir não restaura conteúdo anterior.

## Review Focus

1. **Conteúdo sem arquivo gravável + drop:** com texto digitado (ou arquivo somente leitura aberto), todo drop de arquivo válido pergunta antes; Esc mantém o conteúdo atual sem pedir permissão; drop durante o diálogo é ignorado; Salvar baixa o download e só então abre o arquivo solto.
2. **Serialização do auto-save:** edições rápidas com escrita lenta nunca abrem dois writables ao mesmo tempo e a última escrita gravada é igual ao documento final; `pagehide` e `visibilitychange` hidden gravam imediatamente o pendente. Cobertura em `tests/autosave.spec.js` testes 2–4.
3. **Falha de escrita nunca perde texto:** status `Falha ao salvar`, o editor mantém o texto, a próxima alteração tenta de novo, e trocar de arquivo aborta se o flush do arquivo vinculado falhar. Cobertura em `tests/autosave.spec.js` testes 5 e 8.
4. **Abrir arquivo limpa histórico e não agenda gravação:** `Ctrl+Z` logo após o drop não traz o conteúdo antigo; nenhuma escrita acontece só por abrir. Cobertura em `tests/file-drop.spec.js` teste 15.
5. **Fallback somente leitura e validações:** sem FSA o arquivo abre e digitar não gera escrita; múltiplos arquivos, extensão inválida e falha de leitura/permissão deixam o conteúdo atual e o vínculo intactos. Cobertura em `tests/file-drop.spec.js` testes 3–6 e 13–14, e `tests/autosave.spec.js` teste 9.

---

### Task 1: Abrir por drop, diálogo de conteúdo, fallback somente leitura e status

**Files:**
- Modify: `index.html`
- Modify: `tests/helpers.js`
- Create: `tests/file-drop.spec.js`

**Interfaces:**
- Consumes: `view`/extensões atuais de `index.html`; helpers atuais de `tests/helpers.js`.
- Produces (DOM em `index.html`):
  - `<div id="status" role="status" aria-live="polite"></div>` fixo no canto superior esquerdo, discreto, vazio/oculto quando sem mensagem.
  - `<dialog id="unsaved-dialog" aria-labelledby="unsaved-title">` com `<h2 id="unsaved-title">Salvar o conteúdo atual?</h2>`, `<p>O conteúdo atual não está salvo em nenhum arquivo.</p>`, `<button id="unsaved-save" type="button">Salvar</button>`, `<button id="unsaved-discard" type="button">Descartar</button>`; CSS usando as variáveis existentes, visual Notepad.
- Produces (módulo de `index.html`):
  - `const editorExtensions = [...]` com as extensões atuais (usado no `EditorView` inicial e em `EditorState.create` ao abrir arquivo). Importar `EditorState` de `https://esm.sh/@codemirror/state@6.7.6`.
  - Estado: `let fileHandle = null` (handle gravável vinculado; `null` quando não há), `let fileName = ""`, `let readOnly = false`, `let openingFile = false`, `let dropBusy = false`.
  - `showStatus(text: string): void` (define `#status` via `textContent`; status vazio esconde), `showFileStatus(state: "Salvando…" | "Salvo" | "Falha ao salvar" | "Somente leitura"): void` → `${fileName} · ${state}`, `showWarning(text: string): void` (mostra aviso e após 3000 ms volta ao status do arquivo atual ou vazio; timer cancelado se outro status for mostrado).
  - `askUnsaved(): Promise<"save" | "discard" | "cancel">` — abre o `<dialog>` com `showModal()`; botões fecham e resolvem `"save"`/`"discard"`; evento `cancel` (Esc) faz `preventDefault()`, fecha e resolve `"cancel"`.
  - `downloadCurrent(name: string): void` — `Blob([view.state.doc.toString()], { type: "text/markdown;charset=utf-8" })`, `<a download=name>` temporário com `URL.createObjectURL`, clique, remove, revoga depois; nome `readOnly && fileName ? fileName : "markdown.md"`.
  - `openDroppedFile(items: DataTransferItem[], files: File[], fsa: boolean): Promise<void>` e listeners `dragover`/`drop` em `window`.
- Produces (helpers de teste em `tests/helpers.js`, todos via `page.evaluate`):
  - `installDropStub(page)`: instala `DataTransferItem.prototype.getAsFileSystemHandle` fake (via `Object.defineProperty`, `configurable: true`) devolvendo handle a partir de `this.getAsFile()`; janela ganha `__writes = []` (objetos `{name, text}` empurrados no `close()`), `__permission = "prompt"`, `__requestResult = "granted"`, `__permissionRequests = 0`, `__failRead = false`, `__failWrites = false`, `__writeDelayMs = 0`, `__activeWrites = 0`, `__maxConcurrentWrites = 0`. Handle fake: `{kind: "file", name: file.name, queryPermission: async () => __permission, requestPermission: async () => { __permissionRequests++; __permission = __requestResult; return __permission; }, getFile: async () => { if (__failRead) throw new Error("read"); return file; }, createWritable: async () => ...}`; o writable incrementa `__activeWrites`/atualiza `__maxConcurrentWrites` no create, espera `__writeDelayMs` em `write` e em `close`, falha com `throw new Error("write")` se `__failWrites` estiver ligado (em `write`/`close`), guarda o texto em `write(text)` e no `close` empurra `{name, text}` em `__writes` e decrementa `__activeWrites`.
  - `disableFsa(page)`: redefine `DataTransferItem.prototype.getAsFileSystemHandle` para `undefined` (`configurable: true`).
  - `dropFile(page, name, content)` e `dropFiles(page, [{name, content}, ...])`: criam `DataTransfer`, adicionam `File([content], name, {type: "text/markdown"})`, e despacham `DragEvent("drop", {dataTransfer, bubbles: true, cancelable: true})` em `.cm-content`.

- [ ] **Step 1: Adicionar helpers de stub/drop em `tests/helpers.js` e escrever os testes falhando em `tests/file-drop.spec.js`**

Cada teste coleta `pageerror` + console `error` e termina com `expect(errors).toEqual([])`. Testes (usar `expect.poll` para status/escritas assíncronas):
1. Drop de `notas.md` com `# Nota\n\n**forte**` em doc vazio: `installDropStub(page)` (permissão inicial `"prompt"`), drop → conteúdo abre (`Ctrl+A/Ctrl+C` igual ao conteúdo normalizado), `__permissionRequests === 1`, status `notas.md · Salvo`.
2. Permissão já concedida: `__permission = "granted"`, drop → abre e `__permissionRequests === 0`.
3. Múltiplos arquivos (`dropFiles` com 2): status `Solte um arquivo por vez`, doc continua vazio/não muda.
4. Extensão inválida (`foto.png`): status `Só arquivos .md ou .markdown`, doc inalterado; depois de ~3,5 s o status fica vazio.
5. Permissão negada (`__requestResult = "denied"`): começar com doc vazio; drop → status `Permissão para salvar negada`, doc continua vazio.
6. Falha de leitura (`__failRead = true`): doc com `manter` (sem arquivo) — como há conteúdo sem handle, primeiro o diálogo abre: clicar `#unsaved-discard`; então o status fica `Não foi possível abrir o arquivo` e o doc continua `manter`.
7. CRLF: drop de `notas.md` com `# a\r\n\r\nlinha` → `Ctrl+A/Ctrl+C` igual a `# a\n\nlinha`; status `notas.md · Salvo`.
8. Diálogo com descarte: digitar `texto atual` (sem arquivo); drop `notas.md` (`# Arquivo`) → diálogo visível com título `Salvar o conteúdo atual?` e nota `O conteúdo atual não está salvo em nenhum arquivo.`; clicar `Descartar` → doc vira `# Arquivo`, status `notas.md · Salvo`, nenhum download disparado.
9. Diálogo com salvar: digitar `texto atual`; drop `notas.md`; aguardar `page.waitForEvent("download")` junto ao clique em `#unsaved-save` → `suggestedFilename()` é `markdown.md` e o conteúdo baixado (via `download.path()`) é `texto atual`; depois o doc é `# Arquivo` com status `notas.md · Salvo`.
10. Esc no diálogo: digitar `texto atual`; drop `notas.md` com permissão `"prompt"`; pressionar `Escape` → diálogo some, doc continua `texto atual`, `__permissionRequests === 0`, nenhum download.
11. Drop durante diálogo é ignorado: digitar `texto atual`; drop `primeiro.md` (`# Primeiro`) → diálogo; drop `segundo.md` (`# Segundo`) enquanto aberto → continua um único diálogo; clicar `Descartar` → doc vira `# Primeiro` (não Segundo), status `primeiro.md · Salvo`.
12. Sem diálogo quando já há arquivo vinculado: abrir `notas.md` via drop (doc vazio), depois drop `outro.md` (`# Outro`) sem edições → abre direto, sem diálogo e sem download, doc `# Outro`, status `outro.md · Salvo`.
13. Fallback somente leitura: `disableFsa(page)`, drop `nota.markdown` com `# RO` → abre, status `nota.markdown · Somente leitura`; digitar `x` muda o doc e não cria escritas nem erros; status continua `nota.markdown · Somente leitura`.
14. Fallback + guarda: `disableFsa(page)`, drop `notas.md` com `# RO` (somente leitura aberto), depois drop `outro.md` com `# Outro` → diálogo abre porque não há handle gravável e o doc tem texto; clicar `Salvar` → download com `suggestedFilename()` `notas.md` e conteúdo `# RO`; depois o doc vira `# Outro` em somente leitura (status `outro.md · Somente leitura`).
15. Abrir limpa histórico e não grava: drop `notas.md` (`# Arquivo`) em doc vazio; pressionar `Control+Z` → `Ctrl+A/Ctrl+C` continua `# Arquivo`; esperar ~700 ms e `__writes` continua `[]`, status `notas.md · Salvo`.
16. Drop sem `Files` não abre arquivo nem diálogo: despachar `drop` em `.cm-content` com um `DataTransfer` contendo `text/plain` (`"texto solto"`) e `types` sem `"Files"` → nenhum diálogo, status continua vazio, doc continua vazio (o app não intercepta; o editor pode ou não inserir o texto conforme o comportamento nativo, não é verificado aqui); em seguida um drop de arquivo válido ainda abre normalmente (status `notas.md · Salvo`).

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/file-drop.spec.js --reporter=line`
Expected: FAIL (não há drop, status nem diálogo).

- [ ] **Step 3: Implementar em `index.html`**

- Importar `EditorState` no import existente de `@codemirror/state@6.7.6`; mover as extensões atuais para `const editorExtensions = [...]` e usar no `EditorView` inicial.
- HTML/CSS: `#status` e `<dialog id="unsaved-dialog">` com os textos exatos; status com `:empty{display:none}`; dialog com `::backdrop` discreto, botões/herança das variáveis CSS (`--bg`, `--fg`, `--border`, `--btn-bg`, etc.).
- Listeners em `window`: `dragover` e `drop`. Se `!event.dataTransfer || ![...event.dataTransfer.types].includes("Files")` → return sem `preventDefault`. No `drop` com Files: `event.preventDefault()`; se `dropBusy` → return; depois de coletar itens/handles sincronamente (`fsa` = `typeof DataTransferItem !== "undefined" && typeof DataTransferItem.prototype.getAsFileSystemHandle === "function"`), chamar `openDroppedFile(...)` com try/finally de `dropBusy`.
- Pipeline `openDroppedFile`:
  1. Contagem: `fsa` usa os handles resolvidos (`await Promise.all(handlePromises)`); sem FSA usa `files`. Mais de um → `showWarning("Solte um arquivo por vez")`, return. Zero → return.
  2. `fsa`: se algum handle não tem `kind === "file"` (pasta/null) ou `!/\.(md|markdown)$/i.test(handle.name)` → `showWarning("Só arquivos .md ou .markdown")`, return; guardar `name = handle.name`. Sem FSA: valida `files[0].name` e usa `files[0]`.
  3. Guarda de conteúdo: se `fileHandle === null && view.state.doc.length > 0` → `const choice = await askUnsaved()`; `"cancel"` → return; `"save"` → `downloadCurrent(readOnly && fileName ? fileName : "markdown.md")`; `"discard"` → segue.
  4. `fsa`: `let perm = await handle.queryPermission({ mode: "readwrite" })`; se `perm !== "granted"` → `perm = await handle.requestPermission({ mode: "readwrite" })` (envolver em try/catch; qualquer exceção conta como negado); se `perm !== "granted"` → `showWarning("Permissão para salvar negada")`, return. Depois ler: `const file = await handle.getFile(); const text = await file.text()`; sem FSA: `text = await files[0].text()`. Qualquer falha na leitura → `showWarning("Não foi possível abrir o arquivo")`, return (estado atual intacto).
  5. Normalizar `const doc = text.replace(/\r\n?/g, "\n")`. Só ao final: `fileHandle = fsa ? handle : null; fileName = name; readOnly = !fsa; openingFile = true; try { view.setState(EditorState.create({ doc, extensions: editorExtensions })); } finally { openingFile = false; } view.focus(); showFileStatus(readOnly ? "Somente leitura" : "Salvo");`.
- `showWarning`/`showStatus` usam um único timer de reset (cancelado/limpo quando um status persistente é mostrado). Nunca usar `innerHTML`.
- Nota: o diálogo só pode estar aberto uma vez (flag `dropBusy` cobre; `askUnsaved` resolve uma única vez e remove/aciona listeners de botão uma vez).
- A abrir arquivo, o editor ficará com o histórico zerado (novo `EditorState`), e o preview existente recalcula pelas decorações da nova state.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/file-drop.spec.js tests/base.spec.js tests/inline.spec.js tests/block.spec.js tests/table.spec.js --reporter=line`
Expected: PASS (todos os 16 novos + 35 atuais).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/helpers.js tests/file-drop.spec.js
git commit -m "feat: open dropped markdown files with readwrite permission and unsaved-content guard"
```

---

### Task 2: Auto-save com debounce, fila única, flush e troca de arquivo

**Files:**
- Modify: `index.html`
- Modify: `tests/helpers.js` (se o stub precisar de ajuste para os cenários abaixo)
- Create: `tests/autosave.spec.js`

**Interfaces:**
- Consumes: `#status`, `showFileStatus`, `showWarning`, `showStatus`, `downloadCurrent`, `askUnsaved`, `dropFile`, `installDropStub`, `__writes` (`{name, text}`), flags do stub (`__failWrites`, `__writeDelayMs`, `__activeWrites`, `__maxConcurrentWrites`), `fileHandle`, `fileName`, `readOnly`, `openingFile`, `editorExtensions` da Task 1.
- Produces (módulo de `index.html`):
  - `let lastSavedText = ""` — conteúdo atualmente no disco do arquivo vinculado (atualizado em abertura bem-sucedida e após cada `write`+`close` bem-sucedido).
  - `scheduleSave(): void` — se `!fileHandle` ou `readOnly`, return; mostra `${fileName} · Salvando…`; cancela timer pendente e agenda `setTimeout(() => { saveTimer = null; saveDirty = true; void runWrites(); }, 500)`.
  - `runWrites(): Promise<void>` — garante um único loop de escrita ativo (`let writeLoop = null`): enquanto `saveDirty && fileHandle`, zera `saveDirty`, captura `handle = fileHandle` e `text = view.state.doc.toString()`, faz `const w = await handle.createWritable(); await w.write(text); await w.close();`; se durante a escrita o handle vinculado mudou (`handle !== fileHandle`), descarta o resultado e não toca no status; em sucesso `lastSavedText = text` e mostra status `"Salvo"` (ou `"Salvando…"` se `saveDirty` voltou a ficar true); em erro faz abort best-effort do stream (`await w.abort?.()` em try/catch), marca `lastWriteFailed = true`, mostra `"Falha ao salvar"` e sai do loop (`saveDirty = false; break`). `writeLoop` é limpo no `finally`.
  - `flushSave(): Promise<boolean>` — se há timer pendente, cancela e marca `saveDirty = true`; se `saveDirty || writeLoop || view.state.doc.toString() !== lastSavedText`, aguarda `runWrites()` (e, se ainda houver pendência ou loop ativo ao retornar, aguarda o loop atual terminar e roda de novo); retorna `true` sse `view.state.doc.toString() === lastSavedText` e não falhou na última tentativa. A falha de escrita não pode deixar `saveDirty = true` pendente de retry automático em loop: o retry só ocorre na próxima alteração (via `scheduleSave`) ou por um novo flush; `runWrites` sai do loop ao falhar.
  - Listener de update nas `editorExtensions`: `EditorView.updateListener.of(update => { if (update.docChanged && !openingFile && fileHandle) scheduleSave(); })`. (Abrir arquivo via `view.setState` não agenda gravação.)
  - Listeners: `document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushSave(); })` e `window.addEventListener("pagehide", () => { void flushSave(); })`.
  - Integração no pipeline de abertura: quando já existe arquivo vinculado (`fileHandle !== null`), logo após a guarda de conteúdo (e antes de pedir permissão/ler o novo arquivo), chamar `const ok = await flushSave(); if (!ok) return;` — não mostra outro aviso; o status fica `"Falha ao salvar"`; o vínculo e o doc antigos permanecem. A abertura bem-sucedida atualiza `lastSavedText = doc`.
- Produces (teste): `tests/autosave.spec.js` usando `installDropStub`/`dropFile` + helpers existentes.

- [ ] **Step 1: Escrever os testes falhando em `tests/autosave.spec.js`**

Nota de testes: abrir arquivo não define posição de cursor (fica no início do doc); antes de digitar/inserir nesses testes, clicar em `.cm-content` e pressionar `Control+End` (ou usar `page.keyboard.press("Control+End")` após o foco) para anexar no fim do documento. Cada teste coleta erros e termina `expect(errors).toEqual([])`. Testes:
1. Debounce e gravação do documento inteiro: drop `notas.md` com `inicial`, aguardar status `notas.md · Salvo`; digitar/inserir ` + novo` no editor; após ~100 ms `__writes` ainda `[]` e status `notas.md · Salvando…`; com `expect.poll` (timeout 2000 ms) `__writes` vira `[{ name: "notas.md", text: "inicial + novo" }]` e status `notas.md · Salvo`.
2. Escritas serializadas com edição durante escrita: drop `notas.md` (`base`), `__writeDelayMs = 150`; inserir `1`, esperar ~80 ms, inserir `2`, esperar ~80 ms, inserir `3`; aguardar status `notas.md · Salvo` e `expect.poll(() => __writes.length >= 2)`; `__maxConcurrentWrites === 1`; a última escrita tem `text` igual ao documento final (`base123`) e `name` `notas.md`.
3. Flush em `visibilitychange`: drop `notas.md` (`inicial`), inserir `x`, simular `Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true })` + `document.dispatchEvent(new Event("visibilitychange"))`; com `expect.poll` (timeout 350 ms) a escrita `inicialx` aparece (antes dos 500 ms do debounce), status `notas.md · Salvo`.
4. Flush em `pagehide`: igual ao anterior usando `window.dispatchEvent(new Event("pagehide"))`, esperando a escrita em até ~350 ms.
5. Falha de escrita mantém o texto e próxima alteração tenta de novo: drop `notas.md` (`base`), `__failWrites = true`; inserir `x`; aguardar status `notas.md · Falha ao salvar`; doc continua `basex` (verificar via Ctrl+A/Ctrl+C); `__failWrites = false`; inserir `y`; aguardar status `notas.md · Salvo` e `expect.poll` última escrita `{name: "notas.md", text: "basexy"}`.
6. Toggle de checkbox e undo disparam auto-save: drop `notas.md` com `- [ ] tarefa`, aguardar `Salvo`; clicar no `input.cm-task-checkbox`; aguardar escrita `{name: "notas.md", text: "- [x] tarefa"}` e status `Salvo`; clicar no checkbox de novo (para devolver o foco ao editor) e aguardar a escrita `[ ]`; focar o `.cm-content` e pressionar `Control+Z` → a última escrita (e o doc via Ctrl+A/Ctrl+C) volta a `- [ ] tarefa`; status `Salvo`.
7. Trocar de arquivo vinculado com edição pendente grava o antigo primeiro: drop `notas.md` (`base`); `__writeDelayMs = 150`; inserir `pendente`; imediatamente drop `outro.md` (`# Outro`); aguardar doc `# Outro`, status `outro.md · Salvo`, sem diálogo; `__writes[0]` é `{name: "notas.md", text: "basependente"}` e a última escrita é do `outro.md` (não há escrita do conteúdo antigo em `outro.md`).
8. Troca de arquivo aborta se o flush do vinculado falhar: drop `notas.md` (`base`); `__failWrites = true`; inserir `x`; imediatamente drop `outro.md` (`# Outro`); aguardar status `notas.md · Falha ao salvar`; doc continua `basex` (não abriu `# Outro`), sem diálogo e sem escritas de `outro.md`; `__failWrites = false`; inserir `y` → status `Salvo` e escrita `{name: "notas.md", text: "basexy"}` (vínculo antigo preservado).
9. Digitar em arquivo somente leitura não agenda gravação nem muda status: `disableFsa(page)`, drop `nota.md` (`# RO`), inserir `x`, aguardar ~700 ms → `__writes` `[]` e status `nota.md · Somente leitura`.
10. Regressão de cópia após salvar: com arquivo aberto e editado/gravado, `Ctrl+A/Ctrl+C` devolve o markdown exato do editor (incluindo marcadores), igual ao que foi escrito no arquivo.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/autosave.spec.js --reporter=line`
Expected: FAIL (nenhuma gravação ocorre ainda).

- [ ] **Step 3: Implementar auto-save e integração**

- Implementar estado e funções conforme Interfaces; adicionar `EditorView.updateListener` em `editorExtensions`; listeners de `visibilitychange`/`pagehide`.
- No pipeline de abertura (Task 1), antes de substituir o arquivo vinculado, fazer o flush e abortar se retornar `false`, conforme Interfaces. Ao concluir abertura com sucesso, setar `lastSavedText = doc` (também no fallback somente leitura, para consistência).
- Em `showWarning`/`showFileStatus` não introduzir novos estados; `Falha ao salvar` persiste até uma gravação bem-sucedida ou outra abertura. O timer de reset de aviso de 3 s continua valendo só para avisos.
- CSS não muda além do necessário (status já estilizado na Task 1).

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test --reporter=line`
Expected: PASS (35 atuais + 16 da Task 1 + 10 desta task).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/helpers.js tests/autosave.spec.js
git commit -m "feat: auto-save edits back to the dropped file with debounce, flush and safe file switching"
```
