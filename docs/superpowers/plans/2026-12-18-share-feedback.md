# Feedback do botão Compartilhar e aviso de edição shared — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar feedback visual imediato ao copiar o link compartilhado e mostrar em vermelho pastel que uma edição em documento shared não foi salva.

**Architecture:** Tudo vive em `index.html` (app estático de arquivo único). O botão `#share` ganha classe temporária e um tooltip fixo no body; o status ganha um sufixo de alerta em `<span>` e uma função `showSharedStatus` recalcula o aviso comparando o documento atual com `lastSavedText`.

**Tech Stack:** HTML/CSS/JS inline, CodeMirror 6, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-share-feedback-design.md`

## Global Constraints

- Feedback de cópia bem-sucedida dura 2.000 ms (`SHARE_FEEDBACK_MS = 2000`).
- Tooltip exato: `Link copiado para o clipboard`; classe do botão: `copied`; tooltip alinhado à direita com no mínimo 8 px da borda da viewport.
- Aviso exato: `Link compartilhado - Edição não foi salva`; trecho colorido exato: `Edição não foi salva`; classe `.status-alert`.
- Cores: `--status-danger: #b55353` no claro e `#ff9b9b` no escuro; verde do botão usa `--alert-tip` existente.
- Não alterar o limite de URL, o modal de link grande, a geração do link nem o comportamento de arquivos locais/soltos.
- Textos, ids, classes e valores acima são os valores exatos da spec.

## Review Focus

- Clique repetido durante o feedback verde: o timer é reiniciado, sem sobrar tooltip ou classe.
- Timer de `showWarning` expirando sobre documento shared editado: o status volta com o sufixo vermelho, não só `Link compartilhado`.
- Editar shared e desfazer até o texto original: o aviso vermelho some.
- Viewport estreita/perto da borda direita: o tooltip fica dentro da viewport e não é cortado pelo `overflow: hidden` do header.
- Navegar de shared editado para documento vazio/local: status e alerta são limpos sem resíduo.

---

### Task 1: Feedback visual no botão de compartilhar

**Files:**
- Modify: `index.html` (CSS de `#share`, tooltip, HTML do tooltip, handler de `#share`)
- Test: `tests/share-button.spec.js`

**Interfaces:**
- Consumes: `shareButtonEl`, `showWarning`, `SHARE_WARN_URL_LENGTH`, `SHARE_MAX_URL_LENGTH`, `appRouteUrl`, `sharedRouteForText`, `view`.
- Produces: `clearShareFeedback()`, `showShareFeedback()`, constante `SHARE_FEEDBACK_MS`, `#share-tooltip` e classe `#share.copied` para os testes.

- [ ] **Step 1: Escrever o teste que falha**

Em `tests/share-button.spec.js`, adicionar após o teste 1:

```js
test("1b. cópia bem-sucedida pinta o avião de verde e mostra tooltip por 2s", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    await page.locator(".cm-content").click();
    await replaceDoc(page, "# Feedback");
    const share = page.locator("#share");
    const tooltip = page.locator("#share-tooltip");
    await expect(share).not.toHaveClass(/copied/);
    await expect(tooltip).toBeHidden();

    await share.click();
    await expect(share).toHaveClass(/copied/);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText("Link copiado para o clipboard");
    await expect(share).toHaveAttribute("aria-describedby", "share-tooltip");
    expect(await share.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(26, 127, 55)");
    const buttonBox = await share.boundingBox();
    const tooltipBox = await tooltip.boundingBox();
    expect(tooltipBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height);
    expect(tooltipBox.x).toBeGreaterThanOrEqual(0);
    expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(1000);
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, "# Feedback"));

    await page.waitForTimeout(1100);
    await share.click();
    await page.waitForTimeout(1100);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toBeHidden({ timeout: 1500 });
    await expect(share).not.toHaveClass(/copied/);
    await expect(share).not.toHaveAttribute("aria-describedby", /share-tooltip/);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `npx playwright test tests/share-button.spec.js -g "1b" --reporter=line`
Expected: FAIL porque `#share-tooltip` não existe e `#share` não recebe `copied`.

- [ ] **Step 3: Implementar HTML, CSS e JS em `index.html`**

No CSS, após as regras de `#share:focus-visible`:

```css
#share.copied { color: var(--alert-tip); }
#share-tooltip {
  position: fixed;
  z-index: 40;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--fg);
  color: var(--bg);
  font: 12px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  white-space: nowrap;
  pointer-events: none;
}
#share-tooltip[hidden] { display: none; }
```

No HTML, depois de `</header>`:

```html
<span id="share-tooltip" role="tooltip" hidden>Link copiado para o clipboard</span>
```

No script, junto de `shareButtonEl`:

```js
const shareTooltip = document.getElementById("share-tooltip");
const SHARE_FEEDBACK_MS = 2000;
let shareFeedbackTimer = null;

function clearShareFeedback() {
  if (shareFeedbackTimer !== null) {
    clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = null;
  }
  shareButtonEl.classList.remove("copied");
  shareButtonEl.removeAttribute("aria-describedby");
  shareTooltip.hidden = true;
}

function showShareFeedback() {
  clearShareFeedback();
  const rect = shareButtonEl.getBoundingClientRect();
  shareTooltip.style.top = `${rect.bottom + 6}px`;
  shareTooltip.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
  shareTooltip.hidden = false;
  shareButtonEl.classList.add("copied");
  shareButtonEl.setAttribute("aria-describedby", "share-tooltip");
  shareFeedbackTimer = setTimeout(clearShareFeedback, SHARE_FEEDBACK_MS);
}
```

No handler de `shareButtonEl`:
- depois de `if (sharing) return;`, chamar `clearShareFeedback();`
- depois do `showWarning(...)` de sucesso, chamar `showShareFeedback();`
- não chamar `showShareFeedback()` nos caminhos de erro, `file://` ou limite excedido.

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `npx playwright test tests/share-button.spec.js --reporter=line`
Expected: PASS em todos os testes de `share-button.spec.js`.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/share-button.spec.js
git commit -m "feat: show green share feedback and copy tooltip"
```

---

### Task 2: Aviso de edição não salva em link compartilhado

**Files:**
- Modify: `index.html` (variável CSS, `.status-alert`, estado `currentStatusAlert`, `showStatus`, `showFileStatus`, `showWarning`, `showSharedStatus`, update listener, `applySharedDocument`, `resetToEmptyDocument`)
- Test: `tests/shared-route.spec.js`

**Interfaces:**
- Consumes: `isSharedRoute`, `currentRoute`, `lastSavedText`, `openingFile`, `view`, `statusEl`, `showStatus`, `showWarning`, `applySharedDocument`, `resetToEmptyDocument`.
- Produces: `showSharedStatus()`, variável `currentStatusAlert`, classe `.status-alert`, variável CSS `--status-danger`.

- [ ] **Step 1: Escrever o teste que falha**

Em `tests/shared-route.spec.js`, adicionar após o teste 2:

```js
test("2b. edição em shared mostra aviso vermelho, some ao desfazer e volta após aviso temporário", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await page.emulateMedia({ colorScheme: "light" });
    const doc = "# Original\n\n**forte**";
    await page.goto(sharedUrl(server.url, doc));
    await expect(status(page)).toHaveText("Link compartilhado");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);

    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + edit");
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva");
    const alert = status(page).locator(".status-alert");
    await expect(alert).toHaveText("Edição não foi salva");
    expect(await alert.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(181, 83, 83)");

    await page.keyboard.press("Control+Z");
    await expect(status(page)).toHaveText("Link compartilhado");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);

    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" + edit");
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva");
    await page.locator("#share").click();
    await expect(status(page)).toHaveText("Link copiado");
    expect(await readClipboard(page)).toBe(sharedUrl(server.url, doc + " + edit"));
    await expect(status(page)).toHaveText("Link compartilhado - Edição não foi salva", { timeout: 4000 });
    await expect(status(page).locator(".status-alert")).toHaveText("Edição não foi salva");

    await page.evaluate(() => { location.hash = "#/"; });
    await expect(status(page)).toHaveText("");
    await expect(status(page).locator(".status-alert")).toHaveCount(0);
  } finally {
    await server.close();
  }
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `npx playwright test tests/shared-route.spec.js -g "2b" --reporter=line`
Expected: FAIL porque o status continua `Link compartilhado` após a edição e `.status-alert` não existe.

- [ ] **Step 3: Implementar status com alerta em `index.html`**

No `:root` (claro), adicionar `--status-danger: #b55353;`; no bloco `@media (prefers-color-scheme: dark)`, adicionar `--status-danger: #ff9b9b;`.
Após `#status:empty`, adicionar:

```css
.status-alert { color: var(--status-danger); }
```

Junto de `currentFileStatus`, adicionar `let currentStatusAlert = "";`.

Substituir `showStatus`, `showFileStatus` e `showWarning` por:

```js
function showStatus(text, alert = "") {
  if (warningTimer !== null) {
    clearTimeout(warningTimer);
    warningTimer = null;
  }
  if (!alert) {
    statusEl.textContent = text;
    return;
  }
  const span = document.createElement("span");
  span.className = "status-alert";
  span.textContent = alert;
  statusEl.replaceChildren(`${text} - `, span);
}

function showFileStatus(state) {
  currentFileStatus = `${fileName} · ${state}`;
  currentStatusAlert = "";
  showStatus(currentFileStatus);
}

function showWarning(text) {
  showStatus(text);
  warningTimer = setTimeout(() => {
    warningTimer = null;
    showStatus(currentFileStatus, currentStatusAlert);
  }, 3000);
}
```

Adicionar perto de `applySharedDocument`:

```js
function showSharedStatus() {
  currentFileStatus = "Link compartilhado";
  currentStatusAlert = view.state.doc.toString() !== lastSavedText ? "Edição não foi salva" : "";
  showStatus(currentFileStatus, currentStatusAlert);
}
```

Em `applySharedDocument`, trocar as duas linhas finais (`currentFileStatus = "Link compartilhado"; showStatus("Link compartilhado");`) por `showSharedStatus();`.
Em `resetToEmptyDocument`, limpar `currentStatusAlert = "";` junto de `currentFileStatus = "";`.
No `EditorView.updateListener` dentro de `if (update.docChanged)`, substituir `if (!openingFile && fileHandle) scheduleSave();` por:

```js
if (!openingFile) {
  if (isSharedRoute(currentRoute)) showSharedStatus();
  else if (fileHandle) scheduleSave();
}
```

- [ ] **Step 4: Rodar os testes e ver passar**

Run: `npx playwright test tests/shared-route.spec.js tests/share-button.spec.js tests/pwa.spec.js --reporter=line`
Expected: PASS em todos os testes desses três arquivos.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/shared-route.spec.js
git commit -m "feat: warn when shared document has unsaved edits"
```
