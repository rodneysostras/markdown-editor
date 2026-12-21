export const editorTemplate = `
  <header id="topbar">
    <div id="topbar-left">
      <button id="outline-toggle" type="button" aria-label="Índice" aria-controls="outline" aria-expanded="false" title="Índice"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5.5 3.5h8M5.5 8h8M5.5 12.5h8"/><circle cx="2.5" cy="3.5" r="1" fill="currentColor" stroke="none"/><circle cx="2.5" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="2.5" cy="12.5" r="1" fill="currentColor" stroke="none"/></svg></button>
      <div id="status" role="status" aria-live="polite"></div>
    </div>
    <div data-editor-slot="topbar"></div>
    <div id="top-right">
      <span id="doc-count">0 linhas · 0 caracteres</span>
      <button id="copy" type="button">Copiar markdown</button>
      <button id="share" type="button" aria-label="Compartilhar" title="Compartilhar"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 1.5 7.2 14.2 6 8.6 1.5 7.3Z"/><path d="M6 8.6 14.5 1.5"/></svg></button>
      <!-- biome-ignore lint/a11y/useAnchorContent: aria-label provides the accessible name for the decorative icon -->
      <a id="docs-link" href="#/docs.md" aria-label="Documentação" title="Documentação"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 1.8h5l3 3v9.4H4z"/><path d="M9 1.8v3h3"/><path d="M6 7.3h4M6 9.8h4"/></svg></a>
      <button id="tasks-toggle" type="button" aria-label="Tarefas" aria-controls="tasks" aria-expanded="false" title="Tarefas"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="3" height="3" rx=".5"/><path d="M8 4.5h6M8 11.5h6"/><rect x="2" y="10" width="3" height="3" rx=".5"/><path d="M3 4.5l.7.7 1.3-1.5M3 11.5l.7.7 1.3-1.5"/></svg></button>
    </div>
  </header>
  <span id="share-tooltip" role="tooltip" hidden>Link copiado para o clipboard</span>
  <nav id="outline" aria-label="Índice" aria-hidden="true" inert></nav>
  <nav id="tasks" aria-label="Tarefas" aria-hidden="true" inert></nav>
  <hr id="outline-resize" class="drawer-resize" aria-orientation="vertical" aria-label="Redimensionar índice" aria-controls="outline" aria-valuemin="260" aria-valuemax="520" aria-valuenow="260" tabindex="-1" hidden>
  <hr id="tasks-resize" class="drawer-resize" aria-orientation="vertical" aria-label="Redimensionar tarefas" aria-controls="tasks" aria-valuemin="260" aria-valuemax="520" aria-valuenow="260" tabindex="-1" hidden>
  <dialog id="unsaved-dialog" aria-labelledby="unsaved-title">
    <h2 id="unsaved-title">Salvar o conteúdo atual?</h2>
    <p>O conteúdo atual não está salvo em nenhum arquivo.</p>
    <div class="unsaved-actions">
      <button id="unsaved-cancel" type="button">Cancelar</button>
      <button id="unsaved-save" type="button">Salvar (.md)</button>
      <button id="unsaved-discard" type="button">Abrir arquivo</button>
    </div>
  </dialog>
  <dialog id="docs-dialog" aria-labelledby="docs-dialog-title">
    <h2 id="docs-dialog-title">Abrir a documentação?</h2>
    <p>O documento atual será substituído pelo guia de sintaxe. Baixe o markdown antes para não perder o que você fez.</p>
    <div class="docs-actions">
      <button id="docs-cancel" type="button">Cancelar</button>
      <button id="docs-download" type="button">Salvar (.md)</button>
      <button id="docs-continue" type="button">Abrir documentação</button>
    </div>
  </dialog>
  <dialog id="not-found-dialog" aria-labelledby="not-found-title">
    <h2 id="not-found-title">Arquivo não encontrado</h2>
    <p>Não foi possível abrir o arquivo vinculado a este endereço.</p>
    <div class="not-found-actions">
      <button id="not-found-locate" type="button">Localizar arquivo</button>
      <button id="not-found-cancel" type="button">Cancelar</button>
    </div>
  </dialog>
  <dialog id="invalid-share-dialog" aria-labelledby="invalid-share-title">
    <h2 id="invalid-share-title">Link inválido ou truncado</h2>
    <p>Não foi possível abrir o documento compartilhado.</p>
    <div class="invalid-share-actions">
      <button id="invalid-share-close" type="button">Fechar</button>
    </div>
  </dialog>
  <dialog id="share-limit-dialog" aria-labelledby="share-limit-title">
    <h2 id="share-limit-title">Documento grande demais para link</h2>
    <p>O link passaria de 32.000 caracteres e pode não abrir em navegadores ou apps de mensagem. Baixe o arquivo .md para compartilhar.</p>
    <div class="share-limit-actions">
      <button id="share-limit-download" type="button">Baixar .md</button>
      <button id="share-limit-cancel" type="button">Cancelar</button>
    </div>
  </dialog>
  <div id="editor"></div>
`;
