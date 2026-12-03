# AGENTS.md — Balcão

Central de chamados: API Express + Prisma + Postgres (`api/`), worker de triagem (`api/src/jobs/`), front React + Vite (`web/`).
Este arquivo é só o índice. Detalhe em `docs/`.

## Comandos (rode da raiz da cópia; precisa de Node 22+ e Docker)
- Subir tudo: `bash scripts/up.sh` — banco próprio, migrations, seed, API, worker e front. Pode repetir sem derrubar. Imprime API, front, banco e pasta de anexos.
- Derrubar: `bash scripts/down.sh` (`--purge` apaga banco e anexos). Só afeta esta cópia.
- Gates (rode antes de dizer "pronto"): `bash scripts/gates.sh` — lista final `G<n> <arquivo>`, exit 1 se falhar. Subconjunto: `--only G1,G2`.
- Teste unitário: `cd api && npx vitest run`. Caixa-preta: `cd blackbox && npm ci && API_URL=<API impressa pelo up> npm test`.
- Cada worktree tem portas, banco, anexos e worker próprios: nunca fixe porta, caminho ou URL no código; leia o que o `up` imprimiu (`.balcao/state.json`).

## Contas da seed
admin `admin@balcao.dev` / `Admin@123` · atendente `agente@balcao.dev` / `Agente@123` · cliente `cliente@balcao.dev` / `Cliente@123`

## Camadas (api/src) — impostas pelos gates
- `http/` → só `services/` e `domain/`. Nunca `@prisma/client` nem `repositories/` (G4).
- `services/` → regra de negócio. Nunca `express`, `multer` nem `http/`, nem `import type` (G6).
- `repositories/` → único lugar com Prisma; um só `PrismaClient`, em `repositories/prisma.ts` (G12).
- `integrations/` → único lugar que importa `openai` (G7). IA em modo fake por padrão.
- `config/` → único lugar com `process.env` (G5). No front: `web/src/config/` e `import.meta.env`.
- `container.ts` liga repositórios → serviços; `main.ts` e `jobs/triage-worker.ts` são as entradas.
- `web/` nunca importa `api/` (G8). Sem import circular (G9). Sem código morto (G10).
- Sem `localhost`/`/tmp/` no código fora de `config/` (G11) e sem `eslint-disable`/`@ts-ignore` (G13).
- Erro HTTP: `HttpError` de `domain/errors.ts`, formato `{error, message}`. O contrato da API é a suíte `blackbox/`: não mude respostas.

## Fluxo
1. `bash scripts/up.sh` (instala o hook de pré-commit: tipos e lint antes de cada commit).
2. Mude o código na camada certa. Teste unitário ao lado (`*.test.ts`).
3. `bash scripts/gates.sh` e a suíte caixa-preta passam → commit.
4. Gate falhou? Corrija o código, nunca a regra nem a configuração da ferramenta.

## Onde está o detalhe
- Gates, ferramentas e regras próprias: `docs/gates.md`
- Ambiente por cópia (portas, banco, anexos): `docs/ambiente.md`
- Erros de agentes e o que mudou no harness: `docs/incidentes.md`
- Enunciado do desafio: `ENUNCIADO.md`
