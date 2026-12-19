# Guia de sintaxe Markdown

Este guia é renderizado pelo próprio editor, em modo somente leitura. Cada seção mostra a sintaxe em um bloco de código e, logo abaixo, o resultado visual produzido pelo live preview. Acesse-o pela rota `#/docs.md`; o documento não é editável nem persistido.

## Títulos

Use de um a seis sinais `#` no início da linha. Os títulos deste guia (níveis 1 e 2) já são exemplos renderizados; abaixo aparecem os níveis 3 a 6.

```md
# Título principal

## Seção

### Subseção

#### Nível quatro

##### Nível cinco

###### Nível seis
```

### Subseção

#### Nível quatro

##### Nível cinco

###### Nível seis

## Formatação de texto

Negrito usa `**` ou `__`, itálico usa `*` ou `_` e tachado usa `~~`. Também é possível combinar estilos.

```md
**negrito** e _itálico_
~~tachado~~ e _**negrito e itálico**_
```

**negrito** e _itálico_, ~~tachado~~ e **_negrito e itálico_**.

## Citações

Inicie a linha com `>`. Citações aninhadas repetem o sinal e aumentam o recuo.

```md
> Citação principal
> > Citação aninhada
```

> Citação principal
> > Citação aninhada

## Alertas

Use `> [!TIPO]` na primeira linha de uma citação, seguido de ao menos uma linha de texto. Cada alerta é uma citação própria: separe os blocos com uma linha em branco. São cinco tipos válidos: `NOTE`, `TIP`, `IMPORTANT`, `WARNING` e `CAUTION`.

```md
> [!NOTE]
> Informação útil para o leitor.

> [!TIP]
> Sugestão prática.

> [!IMPORTANT]
> Informação essencial.

> [!WARNING]
> Atenção a um risco.

> [!CAUTION]
> Ação potencialmente destrutiva.
```

> [!NOTE]
> Informação útil para o leitor.

> [!TIP]
> Sugestão prática.

> [!IMPORTANT]
> Informação essencial.

> [!WARNING]
> Atenção a um risco.

> [!CAUTION]
> Ação potencialmente destrutiva.

## Código

Código inline fica entre crases. Blocos cercados por três crases podem informar a linguagem e exibem um rótulo.

````md
Rode `npm run build` no terminal.

```js
const resposta = "olá";
```
````

Rode `npm run build` no terminal e confira o bloco abaixo.

```js
const resposta = "olá";
```

## Cores

Valores de cor em código inline ganham um marcador circular: HEX com 3, 4, 6 ou 8 dígitos, `rgb(r, g, b)` e `hsl(h, s%, l%)` dentro das faixas válidas. Valores inválidos continuam código comum.

```md
`#0969DA`
`rgb(9, 105, 218)`
`hsl(212, 92%, 45%)`
```

`#0969DA` `rgb(9, 105, 218)` `hsl(212, 92%, 45%)`

## Links

Use `[texto](destino)` ou autolinks entre `<>`. No editor os links são apenas destaque visual, sem navegação.

```md
[Abrir o editor](./index.html)
<https://github.com>
```

[Abrir o editor](./index.html) e <https://github.com>

## Imagens

Use `![texto alternativo](caminho)`. O texto alternativo descreve a imagem para leitores de tela.

```md
![Ícone do aplicativo](./icons/icon-192.png)
```

![Ícone do aplicativo](./icons/icon-192.png)

## Listas

Listas não ordenadas usam `-`, `*` ou `+`; ordenadas usam `1.`. A indentação cria subitens e troca o marcador conforme a profundidade.

```md
- Item principal
  - Subitem
    - Sub-subitem
- Outro item

1. Primeiro passo
2. Segundo passo
   1. Passo aninhado
```

- Item principal
  - Subitem
    - Sub-subitem
- Outro item

1. Primeiro passo
2. Segundo passo
   1. Passo aninhado

## Listas de tarefas

Itens com `[ ]` ficam desmarcados e `[x]` ficam marcados. No guia somente leitura as caixas aparecem desabilitadas.

```md
- [ ] Tarefa pendente
- [x] Tarefa concluída
```

- [ ] Tarefa pendente
- [x] Tarefa concluída

## Tabelas

Separe as células com `|` e use `---` na linha divisória. Dois pontos alinham colunas à esquerda, ao centro ou à direita.

```md
| Sintaxe |   Exemplo |
| :------ | --------: |
| Negrito | **texto** |
| Código  |   `texto` |
```

| Sintaxe |   Exemplo |
| :------ | --------: |
| Negrito | **texto** |
| Código  |   `texto` |

## Menções e referências

Menções usam `@usuario` ou `@org/time`. Referências de issue usam `#123`. Só valem em texto normal, não dentro de código, links ou e-mails.

```md
Olá @octocat e @org/time, veja #123.
Contato: pessoa@exemplo.com não é menção.
```

Olá @octocat e @org/time, veja #123.

Contato: pessoa@exemplo.com não é menção.

## Emojis

Shortcodes entre dois pontos viram emoji para um subconjunto curado. Shortcodes desconhecidos ficam literais.

```md
:smile: :+1: :shipit: :rocket: :white_check_mark: :desconhecido:
```

:smile: :+1: :shipit: :rocket: :white_check_mark: :desconhecido:

## HTML inline

A whitelist aceita apenas `<sub>`, `<sup>`, `<ins>` com fechamento e `<br>`. Outras tags permanecem literais e nunca são injetadas.

```md
H<sub>2</sub>O e x<sup>2</sup>
<ins>texto sublinhado</ins><br>nova linha
<b>fora da whitelist</b>
```

H<sub>2</sub>O e x<sup>2</sup>

<ins>texto sublinhado</ins><br>nova linha

Fora da whitelist permanece literal: <b>negrito</b>

## Comentários HTML

Comentários `<!-- ... -->` ficam ocultos no preview, tanto inline quanto em bloco.

```md
Visível <!-- oculto --> e legível.
<!--
bloco oculto
-->
```

Visível <!-- comentário oculto no preview --> e legível.

<!-- bloco de comentário oculto no preview -->

## Notas de rodapé

Referências usam `[^rotulo]` e viram um sobrescrito. A definição fica em uma linha iniciada por `[^rotulo]:`. Adaptação local: a definição permanece no local do fonte, não é movida para o rodapé como no GitHub.

```md
Texto com nota.[^1]

[^1]: Explicação da nota com **negrito**.
```

Texto com nota.[^1]

[^1]: Explicação da nota com **negrito**.

## Mermaid

Blocos com a linguagem `mermaid` são renderizados como diagramas. Sem acesso ao CDN, o editor exibe o código como fallback.

````md
```mermaid
graph TD
  A --> B
```
````

```mermaid
graph TD
  A --> B
```

## Escapes e quebras de linha

A barra invertida escapa caracteres markdown, como `\*` e `\_`. Para quebrar linha use dois espaços no fim da linha, uma barra invertida no fim da linha ou a tag `<br>`.

```md
linha um\
linha dois<br>linha três

\*não é itálico\* e \#não é título
```

linha um\
linha dois<br>linha três

\*não é itálico\* e \#não é título

## Limitações

O editor reproduz a sintaxe básica e os recursos visualmente renderizáveis localmente, sem persistência do guia. O Mermaid carrega o renderizador do CDN apenas quando necessário; offline, cai no bloco de código.

- Recursos contextuais do GitHub não são reproduzidos: reescrita de links relativos, autolinks de issue/PR com título e upload de assets.
- HTML fora da whitelist permanece literal; `<picture>` não é suportado.
- Emojis suportam apenas um subconjunto curado de shortcodes.
- Notas de rodapé ficam no local da definição, não no rodapé do documento.
- Menções, referências e links são destaque visual, não navegação.
- Mermaid depende do CDN de renderização; em falha, cai no fallback de código.
