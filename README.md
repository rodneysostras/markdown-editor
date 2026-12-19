# Markdown Editor

Um editor markdown para quem vive de markdown e não quer abrir uma aplicação inteira ou navegar por painéis só para escrever.

A maioria dos editores aposta em visão dupla — texto de um lado, preview do outro — ou esconde o editor atrás de uma interface pesada. Aqui a página é a própria superfície de edição: o markdown renderiza ao vivo enquanto você escreve, na mesma área, sem painel separado e sem alternar modos.

Pensado para issue descriptions, documentação e notas no GitHub, onde o que você escreve é exatamente o que precisa ser colado.

## Funcionalidades

- **Preview ao vivo na própria página** — títulos, negrito, itálico, riscado, links, imagens, listas, citações, código e tabelas renderizam enquanto você escreve. A linha em edição mostra a fonte com estilo.
- **Sintaxe GitHub** — alertas (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), checklists e tabelas com alinhamento.
- **Diagramas Mermaid** — blocos ` ```mermaid ` viram diagramas renderizados, com tema claro/escuro e fallback para código se a renderização falhar.
- **Tarefas** — drawer lateral com a árvore de tarefas agrupada por seções; marque e desmarque direto no painel.
- **Índice** — outline dos títulos com navegação por clique, em drawer lateral redimensionável.
- **Copiar markdown** — botão (ou seleção normal) copia o markdown exato, sem conversão.
- **Abrir e salvar arquivos** — arraste um `.md` para a página; as alterações são gravadas automaticamente no arquivo original (File System Access API).
- **Atalho Ctrl+S** — salvamento manual com status de gravação visível.
- **Contador de linhas e caracteres** — atualizado em tempo real.
- **Tema claro/escuro** — segue a preferência do sistema.
- **PWA offline** — instalável como app em janela própria e funcional offline depois do primeiro acesso.
- **Build single-file com PWA** — o build Vite gera um único `dist/index.html` com CSS e JavaScript inline, além do service worker e manifest da PWA; o resultado funciona aberto direto do disco ou publicado em qualquer host estático.

## Desenvolvimento

Requisitos: Node.js 24+ e npm. Os testes E2E usam Microsoft Edge (`channel: "msedge"`); se não estiver instalado, rode `npx playwright install msedge`.

```bash
npm install
npm run dev       # servidor de desenvolvimento
npm run build     # gera dist/ (single-file + PWA)
npm run preview   # serve dist/ localmente
npm run test:e2e  # suíte Playwright (exige npm run build antes; usa dist/)
npm run check     # Biome + build + testes E2E
```

## Deploy

O workflow `.github/workflows/deploy.yml` roda `npm ci` e `npm run build` em pushes para `master`, depois publica o conteúdo de `dist/` no GitHub Pages usando GitHub Actions. Os testes de qualidade (`npm run check`) são executados localmente, não no CI.

No GitHub, configure **Settings → Pages → Build and deployment → Source** como **GitHub Actions**.

## Como foi feito

A arquitetura, as decisões de produto e os critérios de qualidade foram definidos por um arquiteto de software. A implementação, os testes e a evolução do código foram conduzidos em ciclos rápidos de especificação e validação com apoio de IA.

O resultado é um editor enxuto, fiel ao markdown e focado em uma única coisa: escrever.
