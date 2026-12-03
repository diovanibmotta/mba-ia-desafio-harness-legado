# Gates

`bash scripts/gates.sh [--only G1,G2] [--verbose]` roda tudo sem parar na primeira falha e termina com uma linha por violação (`G4 api/src/http/routes/x.ts`; G10 de dependência traz o nome do pacote). Exit 1 se algo falhar. Corrija o código, não a regra.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | zero erro de tipo em `api/` e `web/` | `tsc --noEmit` (strict) |
| G2 | lint sem erro nem warning; variável/import sem uso e `any` explícito | ESLint + typescript-eslint (`eslint.config.mjs`) |
| G3 | testes unitários `api/src/**/*.test.ts` passam | vitest |
| G4 | `http/` não importa `@prisma/client` nem `repositories/` | `scripts/gates/arch.mjs` (AST do TypeScript) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | arch.mjs |
| G6 | `services/` não importa `express`, `multer` nem `http/` (inclui `import type`) | arch.mjs |
| G7 | `openai` só em `api/src/integrations/` | arch.mjs |
| G8 | `web/` não importa arquivos de `api/` (inclui `import type`) | arch.mjs |
| G9 | sem import circular em `api/src` e `web/src` (inclui tipos) | arch.mjs (Tarjan) |
| G10 | arquivo, export, tipo ou dependência sem uso | knip (`knip.json`, workspaces `api` e `web`) |
| G11 | própria: sem `localhost`, `127.0.0.1` ou `/tmp/` em literais fora de `config/` | arch.mjs |
| G12 | própria: `new PrismaClient` só em `repositories/prisma.ts` | arch.mjs |
| G13 | própria: sem `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` em `api/src` e `web/src` | arch.mjs |

O arch.mjs lê `import`, `export … from`, `import()`, `require()`, `import x = require()`, `import('x').T` e `/// <reference types>`.
Nada em `api/src` ou `web/src` fica fora das verificações; as únicas exceções são as que definem a regra (`config/` em G5 e G11).

## Regras próprias (motivação e exemplo)
- **G11**: duas cópias rodando juntas colidem em qualquer endereço fixo; o Balcão tinha `localhost:4000` no front e `localhost:5173` no CORS. Exemplo: `harness/regras-proprias/violacoes/G11-endereco-fixo`.
- **G12**: o worker criava o próprio `PrismaClient` lendo `process.env`, fora da camada de dados e com configuração divergente da API. Exemplo: `G12-segundo-prisma-client`.
- **G13**: o `CLAUDE.md` antigo mandava "use `any` para não travar a entrega"; supressão esconde a violação em vez de corrigir. Exemplo: `G13-supressao`.

## Aplicar um exemplo
```
bash harness/regras-proprias/aplicar.sh G11        # planta, roda os gates, mostra a linha e desfaz (--manter deixa os arquivos)
bash harness/regras-proprias/verificar.sh . "bash scripts/gates.sh"   # as três, no formato do kit (git limpo)
bash kit-gates/verificar.sh . "bash scripts/gates.sh"                 # kit do enunciado (G1-G10)
```
Rode o kit sempre que mexer na configuração de uma ferramenta de gate.

## Hook
`.githooks/pre-commit` (ativado pelo `up.sh`) roda G1, G2 e G4–G9, G11–G13. G3 e G10 ficam para o comando completo.
