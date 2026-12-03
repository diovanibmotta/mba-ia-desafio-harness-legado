# Ambiente por cópia

`bash scripts/up.sh` (código em `scripts/up.mjs`, Node puro, roda em Linux, macOS e WSL) faz, nesta ordem:

1. `git config core.hooksPath .githooks` — ativa o hook de pré-commit (tipos, lint e arquitetura).
2. Para API, worker e front da subida anterior desta cópia (por isso rodar de novo é seguro).
3. Escolhe portas livres: API a partir de 4000, front a partir de 5173, Postgres a partir de 5433. A escolha confere bind **e** conexão (o Docker Desktop aceita bind duplicado) e fica em `.balcao/state.json`.
4. `docker compose -p balcao-<hash do caminho> up -d --wait`: um Postgres por cópia, com volume próprio.
5. Escreve `api/.env` (ignorado pelo git) com banco, portas, `UPLOAD_DIR=.balcao/uploads`, `CORS_ORIGIN` do front e `AI_MODE=fake`.
6. `npm ci` na raiz, em `api/` e em `web/` (só quando o lockfile mudou), `prisma generate`, `migrate deploy` e seed idempotente.
7. Sobe `api` (`src/main.ts`), `worker` (`src/jobs/triage-worker.ts`) e `web` (vite com `--port`, `VITE_API_URL` da API da cópia) como processos soltos; PIDs em `.balcao/state.json`, logs em `.balcao/logs/`.
8. Espera `/api/health` e o front responderem e imprime endereços, banco e pasta de anexos.

`bash scripts/down.sh` mata os três processos e roda `docker compose down` do projeto da cópia. `--purge` apaga volume, anexos e `.balcao/`.

Endereços fixos eliminados: porta 4000 da API (`config/env.ts`), origem de CORS (`CORS_ORIGIN`), `VITE_API_URL` (`web/src/config/env.ts`), porta do vite (flag), 5432 do Postgres e `/tmp/balcao/uploads`.
Para achar o que uma cópia está usando: `cat .balcao/state.json` e `api/.env`.
