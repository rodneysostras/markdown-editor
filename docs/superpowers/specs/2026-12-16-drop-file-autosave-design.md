# Drop de arquivo com salvamento automático — Design

## Intenção e por quê

Continuar sendo um `index.html` único (online, CDN permitido), com edição markdown ao vivo e cópia exata, agora capaz de abrir um arquivo `.md` solto na página e gravar cada alteração de volta no arquivo original, como o draw.io. O usuário não escolhe salvar: digita e o arquivo é atualizado.

## Abordagens

1. **File System Access API no drop (escolhida):** soltar o arquivo entrega um `FileSystemFileHandle`; o navegador pede permissão de escrita uma vez e o editor grava direto no arquivo. Chrome/Edge.
2. **Só download de cópia:** não atende "salva no arquivo original".
3. **Servidor local / Electron:** quebra o requisito de um HTML único usado online.

## Comportamento

- **Abrir por drop:** arrastar de fora do navegador um `.md`/`.markdown` (extensão case-insensitive) abre o conteúdo no editor. Texto/URL arrastado continua tendo o comportamento normal do editor (o editor não bloqueia drag de texto).
- **Validações:** mais de um arquivo → aviso "Solte um arquivo por vez"; pasta ou extensão não markdown → "Só arquivos .md ou .markdown"; nada é aberto nem alterado nesses casos.
- **Permissão:** ao soltar com File System Access, consulta permissão `readwrite`; se não concedida, pede (`requestPermission`). Negada (ou pedido rejeitado) → aviso "Permissão para salvar negada", nada é aberto, o conteúdo atual permanece.
- **Leitura:** o novo arquivo é lido com `handle.getFile()` / `file.text()` antes de mexer no conteúdo atual. Falha de leitura → "Não foi possível abrir o arquivo", conteúdo atual intacto.
- **Sem File System Access (Firefox/Safari):** o arquivo é lido via `File` comum e abre em modo somente leitura; status mostra "Somente leitura"; digitar não tenta salvar.
- **Guarda de conteúdo sem arquivo (opção A):** se o editor tem texto e **não** há arquivo gravável vinculado (texto digitado do zero, ou arquivo aberto em somente leitura), antes de abrir o arquivo solto aparece um diálogo modal com "Salvar o conteúdo atual?" e a nota "O conteúdo atual não está salvo em nenhum arquivo.", com dois botões: **Salvar** (baixa o conteúdo atual como `markdown.md`, ou com o nome do arquivo somente leitura aberto, via Blob `text/markdown;charset=utf-8`; depois abre o arquivo solto) e **Descartar** (abre o arquivo solto). Esc/cancelar fecha o diálogo e mantém o conteúdo atual, abortando a abertura. Se há arquivo gravável vinculado, soltar outro arquivo não pergunta: antes de trocar, grava pendências do arquivo antigo; se essa gravação falhar, não troca de arquivo.
- **Auto-save:** toda alteração do usuário no documento (digitação, colar, undo, toggle de checkbox) com arquivo gravável vinculado agenda gravação do documento inteiro 500 ms depois (`handle.createWritable()`, `write(texto)`, `close()`). Gravações são serializadas; a mais recente vence e, se o documento mudar durante uma gravação, outra é agendada. A transação de abertura de arquivo não dispara gravação (o arquivo recém-aberto não é reescrito).
- **Flush:** ao ocultar a aba (`visibilitychange` → hidden) ou sair da página (`pagehide`), grava imediatamente o que estiver pendente no arquivo vinculado.
- **Status:** elemento discreto fixo no canto superior esquerdo, oculto quando vazio: `<nome do arquivo> · Salvando…` durante edição pendente, `· Salvo` após gravar, `· Falha ao salvar` quando a escrita falha (fica visível; o texto nunca é descartado; a próxima alteração tenta de novo), `· Somente leitura` no fallback. Avisos das validações/permissão/leitura aparecem no mesmo lugar por 3 s e depois o status volta ao normal.
- **Sem persistência de vínculo:** recarregar a página perde o handle do arquivo; nada de localStorage.

## Fora de escopo

- Múltiplos arquivos/abas, abrir por seletor de arquivos, arrastar para salvar/criar novo arquivo no disco, watcher de alterações externas, opção manual de salvar, `localStorage`, serviço offline.
- Leitura em Firefox/Safari de arquivo com escrita (limitação de plataforma): somente leitura é o comportamento aceito.

## Decisões deixadas ao construtor

Valores exatos de estilo do status e do diálogo (seguir variáveis CSS existentes e visual Notepad), mecânica interna da fila de gravação, estrutura do fake de drop nos testes.
