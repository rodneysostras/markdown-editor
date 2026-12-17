# Ctrl+S para salvar, status alinhado e to-do em tabela — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `Ctrl+S` salva o markdown (grava no arquivo vinculado ou baixa cópia), o status do arquivo fica alinhado verticalmente ao botão do índice, e um teste garante que to-do em célula de tabela permanece literal como no GitHub.

**Architecture:** Um listener de `keydown` em `document` intercepta `Ctrl/Cmd+S` (sem Shift/Alt): com handle gravável força uma gravação imediata reutilizando `flushSave`/`runWrites`; sem handle gravável baixa o markdown com `downloadCurrent` (nome atual se houver, senão `markdown.md`) e dá feedback curto no `#status`. O alinhamento do status é CSS (centralizar verticalmente no mesmo eixo do toggle). Tabela não muda; só ganha teste de regressão.

**Tech Stack:** HTML/CSS/JS inline em `index.html`; CodeMirror 6 já fixado via esm.sh (nenhum novo import/dependência); testes `@playwright/test@1.66.0` com Edge (`channel: "msedge"`).

**Spec:** `docs/superpowers/specs/2026-12-16-ctrl-s-status-tables-design.md`

## Global Constraints

- App único `index.html` (CSS inline `<style>`, JS inline um `<script type="module">`); sem build/bundler; sem novas dependências/imports; imports só esm.sh com versões já fixadas.
- Markdown é a fonte; cópia exata, preview, índice, drop e auto-save não podem regredir (89 testes atuais continuam passando).
- `Ctrl+S` (`keydown` em `document`): atender `Ctrl+S` e `Cmd/Meta+S` **sem** `Shift` e **sem** `Alt`; `event.preventDefault()` nesses casos; não disparar quando o diálogo `#unsaved-dialog` estiver aberto (`unsavedDialog.open`); funciona com foco em qualquer lugar (editor, sidebar, toggle, botão copiar); `Ctrl+Shift+S`/`Ctrl+Alt+S` ficam com o navegador.
- Com vínculo gravável (`fileHandle !== null && !readOnly`):
  - se nada pendente (`saveTimer === null`, `writeLoop === null`, `!saveDirty`, `view.state.doc.toString() === lastSavedText`, `!lastWriteFailed`): não gravar de novo; apenas garantir status atual do arquivo (`showFileStatus("Salvo")` ou manter `currentFileStatus` coerente — usar `showFileStatus("Salvo")` para feedback do atalho) sem escrita;
  - senão forçar gravação imediata: cancelar timer pendente (materializar em `saveDirty = true`), aguardar/encadear pelo loop único (`runWrites`/`flushSave`) até a última versão do doc estar gravada — sem dois `createWritable` simultâneos (`__maxConcurrentWrites <= 1`), sem disparar timer duplicado, sem escrita extra depois; status `<nome> · Salvando…` durante e `<nome> · Salvo` ao final; em erro `<nome> · Falha ao salvar` persiste, doc intacto, uma única tentativa por Ctrl+S (sem loop infinito de retry: reaproveitar a regra de 1 retry do `flushSave`, que já termina em falha persistente). O salvar deve gravar a versão atual mesmo que uma escrita anterior esteja em voo (última vence).
- Sem vínculo gravável (`fileHandle === null || readOnly`, i.e. texto novo ou arquivo somente leitura): não alterar `fileHandle`/`fileName`/`readOnly`/`lastSavedText`; baixar o conteúdo atual via `downloadCurrent(readOnly && fileName ? fileName : "markdown.md")` (Blob `text/markdown;charset=utf-8`, `<a download>`), mesmo mecanismo existente. Feedback curto no `#status` (ex.: aviso temporário "Download iniciado" por ~3 s que depois restaura o `currentFileStatus`, reaproveitando `showWarning` ou timer próprio; nunca mostrar `<nome> · Salvo` nesse caso, e se o editor não tinha status o status fica vazio após o aviso). Não abrir diálogo extra.
- `Ctrl+S` não pode alterar o documento nem a seleção.
- **Alinhamento do status:** o centro vertical de `#status` deve ser igual ao centro vertical de `#outline-toggle` (toggle `top: 12px; height: 28px` → centro 26px) em todas as faixas/estados (fechado `left: 52px`, aberto `left: 312px`, inclusive pequena). Implementação CSS: ex. `#status { top: 12px; height: 28px; display: flex; align-items: center; line-height: 28px; box-sizing: border-box; }` e manter `#status:empty { display: none; }` vencendo (colocar a regra `:empty` depois ou usar especificidade suficiente). Não mudar `left` nem o `#copy`.
- **Tabela:** nenhum código novo para task list dentro de tabela; célula com `- [ ] tarefa`/`- [x] feito` continua texto literal como no GitHub. Teste de regressão garante ausência de `input.cm-task-checkbox` dentro de `table.cm-table`, texto literal presente e cópia markdown preservada; task list fora da tabela continua com checkbox.
- Testes: `@playwright/test` Edge (`channel: "msedge"`), sem baixar browser; página de `file://`; cada teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`; output pristine. Inputs de download: usar `page.waitForEvent("download")` + `download.suggestedFilename()` + `readFile(download.path(), "utf8")` como em `tests/file-drop.spec.js` teste 9. Para Ctrl+S use `page.keyboard.press("Control+S")`. Não commitar `.superpowers/`.

## Review Focus

1. **Ctrl+S com arquivo vinculado grava já e não duplica:** teste com `installDropStub` (drop `notas.md`), editar, apertar Ctrl+S antes dos 500 ms → escrita `{name:"notas.md", text: doc}` ocorre bem antes do debounce (poll curto, sem esperar 500 ms além do necessário), status `notas.md · Salvo`, sem segundo write automático depois (esperar >700 ms e `__writes.length === 1`); com doc já salvo, Ctrl+S não cria nova escrita; edição durante escrita lenta (`__writeDelayMs`) + Ctrl+S mantém `__maxConcurrentWrites === 1` e a última escrita é o doc final; falha (`__failWrites`): status `Falha ao salvar`, doc intacto, próxima alteração/save retoma; Ctrl+S com editor desfocado (foco no sidebar/botão copiar) também grava.
2. **Ctrl+S sem vínculo baixa cópia:** texto novo digitado → Ctrl+S dispara download `markdown.md` com o conteúdo exato do editor, sem diálogo, sem mudar vínculo/status para `<nome> · Salvo`, feedback curto temporário aparece e volta; segundo Ctrl+S baixa de novo. Arquivo aberto em somente leitura (`disableFsa`, `nota.md`) → Ctrl+S baixa `nota.md` com o conteúdo atual e o status permanece `nota.md · Somente leitura` após o aviso.
3. **Diálogo aberto bloqueia Ctrl+S:** com `#unsaved-dialog` aberto (texto digitado + drop de arquivo), Ctrl+S não baixa nada e não grava, diálogo continua aberto; Escape fecha; depois Ctrl+S normal funciona.
4. **Alinhamento do status:** em viewport 1000 e 1440 com arquivo aberto (status com texto), centro Y de `#status` igual ao centro Y de `#outline-toggle` (±1px) com painel fechado e aberto (após settle); `#status` vazio continua escondido (`display:none`); status aberto continua visível e fora do sidebar (left 312px); toggle não muda.
5. **Tabela literal + regressão:** tabela com `| Tarefa | Estado |\n| --- | --- |\n| - [ ] fazer | - [x] feito |` renderizada mostra texto literal `- [ ] fazer`/`- [x] feito` nas células, nenhum `input.cm-task-checkbox` dentro de `table.cm-table`; task list `- [ ] fora` fora da tabela continua com checkbox; cópia Ctrl+A/Ctrl+C exata; 89 testes anteriores passam.

---

### Task 1: Ctrl+S (gravar no vinculado / baixar cópia), status alinhado e teste de tabela literal

**Files:**
- Modify: `index.html`
- Create: `tests/save-status-table.spec.js`

**Interfaces:**
- Consumes (em `index.html`): `view`, `unsavedDialog`, `fileHandle`, `fileName`, `readOnly`, `saveTimer`, `saveToken`, `saveDirty`, `writeLoop`, `lastSavedText`, `lastWriteFailed`, `cancelSaveTimer()`, `runWrites()`, `flushSave()`, `downloadCurrent(name)`, `showFileStatus(state)`, `showWarning(text)`, `showStatus(text)`, `currentFileStatus`, `statusEl`; helpers de teste `openEditor`, `replaceDoc`, `readClipboard`, `installDropStub`, `dropFile`, `disableFsa` (`tests/helpers.js`).
- Produces (em `index.html`):
  - Listener `document.addEventListener("keydown", (event) => {...})` para salvar: condição `(event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s"`; `event.preventDefault()`; se `unsavedDialog.open` → return. Caso contrário executar `saveNow()`. Ignorar `event.repeat` (segurar Ctrl+S não dispara gravações repetidas).
  - `async function saveNow(): Promise<void>`:
    - se `fileHandle !== null && !readOnly`: forçar gravação imediata pela fila existente: se nada pendente (`saveTimer === null && writeLoop === null && !saveDirty && view.state.doc.toString() === lastSavedText && !lastWriteFailed`) → `showFileStatus("Salvo")` e return; senão materializar timer pendente (`cancelSaveTimer(); saveDirty = true`) se houver, mostrar `<nome> · Salvando…` e aguardar `flushSave()` (que já serializa pelo loop único, espera escrita em voo e faz a última versão vencer, com no máximo 1 retry após falha). Não deixar timer pendente; se uma edição nova chegar durante o await, o `scheduleSave` normal dela cuida do restante (não duplicar). Cuidado com o estado após falha: com `lastWriteFailed` e doc diferente de `lastSavedText`, `flushSave()` tenta 1 vez e retorna false; se já houve retry na mesma chamada, não chamar `flushSave` em loop.
    - senão (sem vínculo gravável): `downloadCurrent(readOnly && fileName ? fileName : "markdown.md")` e feedback temporário curto via `showWarning("Download iniciado")` (após 3 s restaura `currentFileStatus`, que para arquivo somente leitura é `nota.md · Somente leitura` e para texto novo é vazio) — não usar `showFileStatus`.
  - CSS `#status` alinhado (ver Global Constraints), `#status:empty` continua `display:none`.
- Produces (testes em `tests/save-status-table.spec.js`): todos os testes do Review Focus 1–5 (ver Step 1 abaixo).

- [ ] **Step 1: Escrever os testes falhando em `tests/save-status-table.spec.js`**

Cada teste coleta `pageerror` + console `error` e termina `expect(errors).toEqual([])`. Usar `readFile` de `node:fs/promises` para conteúdo de download e `installDropStub`/`dropFile` para vincular arquivo. Testes:
1. Ctrl+S com vinculado grava antes do debounce e não duplica: `openEditor`, `installDropStub`, `dropFile(page, "notas.md", "base")`, aguardar status `notas.md · Salvo` e `__writes` com 1 item (abertura não grava; `__writes` deve estar vazio após o drop; anotar comprimento 0). Clicar `.cm-content`, `Control+End`, `insertText(" editado")`. Apertar `Control+S` imediatamente. `expect.poll` (timeout ~400 ms) `__writes` vira 1 item `{name:"notas.md", text:"base editado"}` e status `notas.md · Salvo`; esperar ~700 ms e `__writes.length` continua 1 (o debounce cancelado não gerou escrita extra). Sem erros.
2. Ctrl+S sem pendência não grava de novo: após abrir `notas.md` ("base") e aguardar `Salvo`, `__writes.length` 0; pressionar `Control+S`; aguardar ~300 ms → `__writes.length` 0, status `notas.md · Salvo`.
3. Ctrl+S desfocado (foco no sidebar/copiar) grava: abrir `notas.md` ("base"), editar (`Control+End` + `insertText("x")`), abrir índice (clique no botão "Índice") ou focar `#copy` (`page.locator("#copy").focus()`), pressionar `Control+S` → poll escrita `{name:"notas.md", text:"basex"}` e status `notas.md · Salvo`; sem erros.
4. Ctrl+S com escrita lenta em voo serializa e última vence: abrir `notas.md` ("base"), `__writeDelayMs = 200`; editar "1" (dispara debounce), aguardar `__activeWrites === 1` via poll; editar "2" (ou digitar antes de Ctrl+S) e pressionar `Control+S`; aguardar status `notas.md · Salvo` e poll da última escrita com texto final do doc (`base12` ou o final real) e `__maxConcurrentWrites === 1`. (Ajustar a sequência para ser determinística sem sleeps frágeis: usar poll em `__activeWrites`.)
5. Ctrl+S com falha de escrita: abrir `notas.md` ("base"), `__failWrites = true`, editar "x", `Control+S`; aguardar status `notas.md · Falha ao salvar`; doc continua `basex` (via copy); `__failWrites = false`; `Control+S` → nova tentativa grava `{name:"notas.md", text:"basex"}` e status `Salvo` (sem loop infinito de retries).
6. Ctrl+S sem vínculo baixa `markdown.md` com o doc: `openEditor`, `replaceDoc(page, "# Novo\n\n**forte**")`; `const dl = page.waitForEvent("download"); await page.keyboard.press("Control+S"); const download = await dl;` → `download.suggestedFilename()` é `markdown.md`; `await readFile(await download.path(), "utf8")` igual a `"# Novo\n\n**forte**"`; `#unsaved-dialog` não abriu; status mostra feedback temporário (texto escolhido pelo construtor, não contém `· Salvo`); após ~3,3 s status fica vazio (ou volta ao corrente vazio); segundo `Control+S` baixa de novo; doc/cópia inalterados.
7. Ctrl+S em arquivo somente leitura baixa com o nome do arquivo e mantém status: `openEditor`, `disableFsa(page)`, `dropFile(page, "nota.md", "# RO")` → status `nota.md · Somente leitura`; editar no editor (focar `.cm-content`, `Control+End`, `insertText("!")`); `Control+S` → download com `suggestedFilename()` `nota.md` e conteúdo `"# RO!"`; nenhum diálogo; status mostra aviso temporário durante ~3 s e volta a `nota.md · Somente leitura`; `__writes` (se stub existir) continua vazio; sem erros.
8. Diálogo aberto bloqueia Ctrl+S: `openEditor`, `installDropStub`, `replaceDoc(page, "texto atual")`, `dropFile(page, "notas.md", "# Arquivo")` → `#unsaved-dialog` visível; configurar listener de download ausente (`page.on("download", ...)` contando) e apertar `Control+S`; aguardar ~300 ms → nenhum download, diálogo continua visível, doc atual inalterado; `Escape` fecha; `Control+S` agora baixa `markdown.md` com "texto atual".
9. Status alinhado ao toggle: viewport 1000x700 e depois 1440x900; abrir `notas.md` via `installDropStub`/`dropFile` para ter status `notas.md · Salvo`; medir centros Y: `Math.abs((statusBox.y + statusBox.height/2) - (toggleBox.y + toggleBox.height/2)) <= 1` com painel fechado; clicar toggle, esperar ~300 ms (transição/settle), medir novamente com painel aberto (mesma tolerância) e `status` visível; verificar que `getComputedStyle(status).left` continua `52px` fechado e `312px` aberto em 1000px; fechar; com doc vazio/novo sem status, `#status` tem `display: none` (`toBeHidden`).
10. Tabela com `- [ ]` literal e task fora com checkbox: `openEditor`, doc `"| Tarefa | Estado |\n| --- | --- |\n| - [ ] fazer | - [x] feito |\n\n- [ ] fora da tabela"`. Focar `.cm-content` e `Control+End` (cursor no parágrafo final, fora da tabela; como o editor fica focado, a table widget renderiza porque a seleção não toca a tabela). Verificar `table.cm-table` visível; `td` texts contêm `"- [ ] fazer"` e `"- [x] feito"` literais; `page.locator("table.cm-table input.cm-task-checkbox")` count 0; existe exatamente 1 `input.cm-task-checkbox` fora da tabela (task list no parágrafo final); Ctrl+A/Ctrl+C → `readClipboard` igual ao doc original; ao clicar numa célula/heading etc. não muda fonte; sem erros.

- [ ] **Step 2: Rodar e confirmar falha**

Run: `npx playwright test tests/save-status-table.spec.js --reporter=line`
Expected: FAIL (Ctrl+S não baixa/grava; status desalinhado em ~2px; teste de tabela deve passar já — é regressão).

- [ ] **Step 3: Implementar em `index.html`**

- CSS `#status` centralizado verticalmente no eixo do toggle (`top: 12px; height: 28px; display: flex; align-items: center; line-height: 28px; box-sizing: border-box;`) mantendo `#status:empty { display: none; }` vencendo (ajustar ordem/especificidade se necessário) e `left` 52/312 inalterados.
- JS: adicionar `saveNow()` e o listener `keydown` de Ctrl/Cmd+S em `document` (pode ser registrado no fim do módulo; referências resolvidas em runtime). `Ctrl+S` ignora se `unsavedDialog.open` e ignora `event.repeat`; `preventDefault()` sempre na combinação atendida. Forçar gravação usando `flushSave()` após cancelar timer/materializar `saveDirty` e mostrar `showFileStatus("Salvando…")` (não chamar `runWrites` em paralelo ao `flushSave`). Sem vínculo: chamar `downloadCurrent` e o aviso curto via `showWarning` (ou timer próprio que restaure `currentFileStatus`).
- Não alterar comportamento de tabela/task; o teste 10 deve continuar passando.

- [ ] **Step 4: Rodar e confirmar sucesso**

Run: `npx playwright test tests/save-status-table.spec.js tests/base.spec.js tests/inline.spec.js tests/block.spec.js tests/table.spec.js tests/file-drop.spec.js tests/autosave.spec.js tests/outline.spec.js --reporter=line`
Expected: PASS (89 atuais + 10 novos = 99).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/save-status-table.spec.js
git commit -m "feat: save on Ctrl+S, align file status with outline toggle and cover literal table tasks"
```
