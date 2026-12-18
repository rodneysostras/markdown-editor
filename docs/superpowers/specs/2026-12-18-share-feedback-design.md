# Feedback do botão Compartilhar e aviso de edição em link compartilhado — Design

## Intenção e por quê

O botão de compartilhar já copia a URL do snapshot atual, mas o único feedback é um texto temporário no `#status`, que some no header compacto e não chama atenção. Além disso, um documento aberto por link compartilhado é editável em memória sem autosave; hoje nada indica que a edição não será salva. O usuário precisa de confirmação clara ao copiar o link e de um aviso persistente quando o snapshot compartilhado for alterado.

## Abordagens

1. **Feedback no botão + status com trecho colorido (escolhida):** o botão `#share` recebe uma classe temporária que pinta o ícone com o verde existente (`--alert-tip`) e um tooltip fixo próprio, fora do header, para não ser cortado pelo `overflow: hidden`. O `#status` passa a aceitar um sufixo de alerta renderizado em `<span class="status-alert">` com vermelho pastel.
2. **Usar só o atributo `title` nativo:** menor código, mas o title não aparece de forma confiável no clique (especialmente em toque e foco) e não dá feedback visual imediato. Rejeitada.
3. **Bloquear edição em shared:** impede a edição em vez de avisar; muda um comportamento existente do snapshot editável. Rejeitada.

## Botão de compartilhar

- Clique bem-sucedido em HTTP(S) dentro do limite de URL continua copiando a URL e mostrando o feedback atual em `#status` (`Link copiado` ou `Link copiado · pode falhar em alguns apps`).
- Ao copiar com sucesso, `#share` ganha a classe `copied` por 2.000 ms. `#share.copied` usa `color: var(--alert-tip)`, deixando o ícone (e o traço do SVG, que usa `currentColor`) verdes.
- Um `<span id="share-tooltip" role="tooltip" hidden>Link copiado para o clipboard</span>` aparece por 2.000 ms, posicionado com `position: fixed` abaixo do botão e alinhado à direita, com margem mínima de 8 px da borda direita da viewport. Enquanto visível, o botão recebe `aria-describedby="share-tooltip"`.
- Todo clique novo limpa o feedback anterior antes de processar; um novo sucesso reinicia o timer de 2.000 ms. Ao terminar o timer, a classe, o `aria-describedby` e o tooltip são removidos.
- Falha de clipboard, `file://` e documento acima de 32.000 caracteres não mostram verde nem tooltip.

## Edição de link compartilhado

- Documento shared recém-aberto mantém o status `Link compartilhado`, sem alerta.
- Em qualquer mudança de documento que não seja o carregamento inicial, se a rota atual é shared, o status compara o texto atual com `lastSavedText` (snapshot carregado):
  - diferente: `Link compartilhado - Edição não foi salva`, com `Edição não foi salva` dentro de `<span class="status-alert">`;
  - igual (ex.: desfazer até o texto original): volta para `Link compartilhado` sem alerta.
- Vermelho pastel: `--status-danger: #b55353` no tema claro e `#ff9b9b` no escuro; `.status-alert { color: var(--status-danger); }`.
- Mensagens temporárias existentes (`Link copiado`, `Download iniciado`, avisos) continuam usando `showWarning`; quando o timer de 3.000 ms expira, o status base é restaurado com o mesmo sufixo de alerta, se houver.
- Arquivos locais e arquivos soltos (sem FSA) não mudam de comportamento.

## Não-objetivos

- Alterar compressão, formato do link, limite de 32.000 caracteres, modal de link grande, rotas ou autosave local.
- Adicionar fallback de clipboard para navegadores sem `navigator.clipboard`.
- Bloquear edição de documento compartilhado ou sincronizar a URL durante a edição.

## Riscos e limites

- O tooltip é posicionado no momento do clique; um redimensionamento da janela durante os 2.000 ms de exibição pode desalinhá-lo até o próximo clique.
- O aviso de edição cobre apenas rotas shared; arquivos abertos via drop sem FSA continuam com `Somente leitura` como antes.
