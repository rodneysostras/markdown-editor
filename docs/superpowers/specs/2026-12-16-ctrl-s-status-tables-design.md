# Ctrl+S para salvar, status alinhado ao botão do índice e to-do em tabela — Design

## Intenção e por quê

1. `Ctrl+S` deve salvar o markdown em vez de abrir o "Salvar página" do navegador: com arquivo vinculado grava nele agora; sem arquivo vinculado baixa uma cópia `markdown.md` (ou com o nome do arquivo somente leitura aberto).
2. O status do arquivo salvo deve ficar alinhado verticalmente com o botão de abrir o índice (ícone), no topo.
3. To-do `[ ]` dentro de tabela: o GitHub não renderiza task lists em células de tabela (verificado via API `POST /markdown` modo gfm: `- [ ] fazer` em célula sai literal; listas/task lists não são permitidas em células GFM). Nosso editor já mostra literal, igual ao GitHub; nenhum código novo para paridade. Fica registrado como não-objetivo.

## Comportamento

### Ctrl+S
- Listener `keydown` em `document`: atender `(ctrlKey || metaKey) && !altKey && !shiftKey && key.toLowerCase() === "s"` e chamar `preventDefault()`; `Ctrl+Shift+S`/`Ctrl+Alt+S` ficam com o navegador (fora de escopo).
- `Ctrl+S` funciona mesmo com o foco no editor, no sidebar ou no botão copiar. Se o diálogo de conteúdo não salvo está aberto, não disparar salvamento por trás (ignorar).
- Com **arquivo vinculado gravável** (`fileHandle !== null && !readOnly`): força gravação imediata do documento atual no arquivo vinculado (não esperar debounce 500 ms); usa o mesmo loop `runWrites`/`flushSave` existente — cancela timer pendente e grava já, mostra `<nome> · Salvando…` e depois `<nome> · Salvo` (ou `<nome> · Falha ao salvar` em erro, mantendo texto e status de falha). Se uma gravação está em andamento, aguarda/encadeia de modo que ao final a última versão esteja gravada; nada de dois writables concorrentes (`__maxConcurrentWrites <= 1`). Se já está tudo salvo (doc === `lastSavedText`, sem timer/loop), não precisa regravar: apenas garante status `<nome> · Salvo` sem erro; (regravar é aceitável? melhor não gerar escrita desnecessária).
- Sem arquivo vinculado gravável (texto novo, ou arquivo somente leitura aberto via fallback `File`): baixa o conteúdo atual como `markdown.md` (ou `fileName` quando um arquivo somente leitura está aberto), Blob `text/markdown;charset=utf-8`, mesmo mecanismo do `downloadCurrent`; sem mudar `fileHandle`/`fileName`/`readOnly` (continua sem vínculo/somente leitura; próximo Ctrl+S baixa de novo). Feedback: um aviso temporário curto no `#status` (ex.: `Download iniciado`, restaurado ao status atual depois de ~3 s; nunca `<nome> · Salvo`, que é reservado a gravação no arquivo vinculado). Nenhum diálogo extra; Ctrl+S baixa direto (decisão: simples e consistente com o botão Salvar do diálogo).
- `Ctrl+S` não deve disparar o dialog de impressão/salvar do navegador (`event.preventDefault()`). Teste: espiar que defaultPrevented? Playwright não abre o diálogo nativo; verificar via download/botão e que `Ctrl+S` com foco em controles não causa erros.

### Status alinhado ao botão do índice
- O centro vertical de `#status` deve coincidir com o centro vertical de `#outline-toggle` (toggle: `top: 12px`, `height: 28px`, centro y = 26px). `#status` passa a ter centro em 26px: p.ex. `top: 12px; height: 28px; display: flex; align-items: center; line-height: 28px; box-sizing: border-box;` (ajustar `:empty` para continuar escondido com `display: none` — atenção: regra `#status:empty { display:none }` deve continuar vencendo o `display:flex`). `left` continua 52px fechado / 312px aberto; em janela pequena com toggle deslocado, mesmo alinhamento.
- Não mudar o posicionamento horizontal nem o alinhamento do `#copy`.

### To-do em tabela
- Sem mudança de comportamento: `- [ ]` dentro de célula continua literal, como no GitHub. Um teste de regressão garante que célula com `- [ ] tarefa` e `- [x] feito` renderiza texto literal (sem `input.cm-task-checkbox` dentro de `table.cm-table`) e a cópia preserva o markdown; a task list fora da tabela continua renderizando checkbox.

## Fora de escopo

- "Salvar como" com seletor nativo criando vínculo FSA; múltiplos arquivos; `Ctrl+Shift+S`; atalhos configuráveis; re-renderizar task list dentro de tabela (comportamento só local); mudar a posição horizontal do status ou o botão copiar.

## Abordagens

1. **Listener de `keydown` + reuso de `flushSave`/`downloadCurrent` (escolhida):** `Ctrl/Cmd+S` sem Shift/Alt previne o default; se há handle gravável, força gravação imediata via funções existentes; senão chama `downloadCurrent(nome)`. Status via CSS flex/alinhamento. Nenhum código novo para tabela, só teste de regressão.
2. Registrar atalho via `keymap` do CodeMirror: não cobre foco fora do editor (ícone, sidebar, copiar) e não previne o "Salvar página" quando foco está fora; rejeitado.
3. Serviço Worker/Streams para salvar: complexidade desnecessária; rejeitado.

## Decisões deixadas ao construtor

- Texto/duração exatos do feedback de download do Ctrl+S sem vínculo (usar um aviso curto claro que não pareça "Salvo" de arquivo vinculado; restaurar o `currentFileStatus` depois, aproveitando `showWarning`/timer existente ou timer próprio).
- Mecânica exata de "forçar gravação imediata" reusando `flushSave`/`runWrites`/`cancelSaveTimer` sem quebrar retry único após falha nem concorrência; garantir que não agende gravação duplicada do timer.
- Micro-valores do CSS de alinhamento do status (desde que centro vertical igual ao do toggle em todas as faixas/estados e `#status:empty` escondido).
