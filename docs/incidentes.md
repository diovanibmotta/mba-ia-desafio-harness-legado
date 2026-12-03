# Registro de incidentes

Erros reais dos agentes (Claude Code) durante a montagem do harness e a mudança que impede a repetição. Cada hash é de um commit deste repositório que mexe no harness (`git show --stat <hash>`).

## 1. Edições por regex que não faziam nada (CRLF)
- **O que aconteceu:** o agente aplicou edições em `ticket-service.ts` por script com regex multilinha (`\n}\n\n`). No Windows o checkout vinha em CRLF, o regex não casou, o script saiu sem erro e o agente seguiu como se a edição existisse. O mesmo CRLF quebraria `#!/usr/bin/env bash` nos scripts.
- **Mudança no harness:** `.gitattributes` força `eol=lf` em tudo (e nos scripts e hooks).
- **Commit:** `4a65049`

## 2. Gates "passaram" sem rodar nenhum gate
- **O que aconteceu:** o primeiro `scripts/gates.sh` do agente imprimiu "Todos os gates passaram" e saiu com 0 sem executar nada: o parse de `--only` usava `argv[indexOf(...)+1]` com índice -1 e filtrou todos os gates. Com a base atual violando as regras, o agente só percebeu porque esperava falhas.
- **Mudança no harness:** o runner agora sai com 2 se um ID de `--only` não existe ou se algum gate pedido não reportou resultado, e imprime uma linha `ok`/`FALHOU` por gate.
- **Commit:** `c76c044`

## 3. Segunda cópia escolheu a porta do banco da primeira
- **O que aconteceu:** ao subir a segunda worktree, o agente confiou em "tentar `listen` na porta" para ver se estava livre. No Docker Desktop o bind duplicado é aceito, a porta 5433 (já publicada pelo Postgres da cópia A) pareceu livre e o `docker compose up` da cópia B falhou com "port is already allocated".
- **Mudança no harness:** `isFree` também tenta conectar na porta, e `up.mjs` repete a subida do banco com a próxima porta se o Docker recusar.
- **Commit:** `a4d62ee`
