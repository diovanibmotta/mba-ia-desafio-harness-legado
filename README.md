# Balcão

Central de chamados: clientes abrem chamados, uma IA faz a triagem em segundo plano (modo fake por padrão, sem chave), atendentes respondem e o admin acompanha os números.

- `api/`: API (Express + Prisma + Postgres) e worker de triagem (`api/src/jobs/`)
- `web/`: front React + Vite
- `blackbox/`: suíte caixa-preta da API (o contrato HTTP)
- `scripts/`, `.githooks/`, `harness/`, `kit-gates/`: o harness (ambiente, gates, hook)

## Como rodar

Pré-requisitos: Node.js 22+, Docker com `docker compose`, Git. Linux, macOS ou WSL.

```bash
bash scripts/up.sh      # sobe banco, API, worker e front; pode repetir sem derrubar
bash scripts/down.sh    # derruba só esta cópia (--purge apaga também banco e anexos)
bash scripts/gates.sh   # todos os gates; lista final "G<n> <arquivo>", exit 1 se falhar
```

A subida instala dependências com `npm ci`, cria `api/.env`, migra, roda a seed idempotente e imprime: URL da API, URL do front, URL do banco e pasta de anexos daquela cópia. Cada worktree (`git worktree add ../outra`) recebe portas, Postgres, pasta de anexos e worker próprios. Também ativa o hook de pré-commit.

Suíte caixa-preta (com a cópia no ar, usando a URL da API impressa):

```bash
cd blackbox && npm ci && API_URL=http://localhost:4000 npm test
```

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

| Regra | O que barra | Ferramenta |
|---|---|---|
| G1 | erro de tipo em `api/` e `web/` | tsc |
| G2 | lint (variável/import sem uso, `any`) | ESLint + typescript-eslint |
| G3 | testes unitários da API | vitest |
| G4 | `http/` importando Prisma ou `repositories/` | AST (`scripts/gates/arch.mjs`) |
| G5 | `process.env` / `import.meta.env` fora de `config/` | AST |
| G6 | `services/` importando express, multer ou `http/` | AST |
| G7 | `openai` fora de `integrations/` | AST |
| G8 | `web/` importando `api/` | AST |
| G9 | import circular | AST (Tarjan) |
| G10 | arquivo, export, tipo ou dependência sem uso | knip |
| G11 (própria) | `localhost`/`127.0.0.1`/`/tmp/` fixos fora de `config/` | AST |
| G12 (própria) | `new PrismaClient` fora de `repositories/prisma.ts` | AST |
| G13 (própria) | `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` | AST |

Exemplo de violação de cada regra própria (aplica, roda os gates, desfaz): `bash harness/regras-proprias/aplicar.sh G11` (ou `G12`, `G13`). Todas de uma vez: `bash harness/regras-proprias/verificar.sh . "bash scripts/gates.sh"` (precisa de `git status` limpo). Kit do enunciado: `bash kit-gates/verificar.sh . "bash scripts/gates.sh"`. Motivações em [docs/gates.md](docs/gates.md).

## Decisões

- **Isolamento das cópias:** o `up` identifica a cópia pelo hash do caminho; um projeto `docker compose` (Postgres, rede e volume) por cópia; portas livres escolhidas por bind e conexão e guardadas em `.balcao/state.json`; `api/.env` gerado com `UPLOAD_DIR` dentro de `.balcao/`; o front recebe `VITE_API_URL` e `--port`, e a API aceita no CORS só a origem do front da cópia. Detalhes em [docs/ambiente.md](docs/ambiente.md).
- **Violações corrigidas (sem supressão):** rotas passaram a receber serviços (`container.ts` é a raiz de composição); saúde e estatísticas ganharam serviço e repositório; `suggest-reply` virou `SuggestionService` usando o cliente de IA de `integrations/`; `HttpError` foi para `domain/`; upload recebe usuário e arquivo em vez do `Request` do Express; config central de variáveis em `api/src/config` e `web/src/config`; o worker usa o repositório; tipos do front duplicados em vez de importar `api/`; ciclo `ticket-service`↔`notification-service` desfeito; removidos `legacy-sla`, `lodash`, `axios` e exports mortos; seed idempotente. A API responde exatamente como antes (suíte caixa-preta, 51 testes, nas duas cópias).
- **Documentação para agentes:** o `CLAUDE.md` antigo (comandos inexistentes como `npm run migrate`, pasta `controllers/`, "use `any`", "nunca rode a seed duas vezes") foi substituído por um ponteiro para o [AGENTS.md](AGENTS.md), um índice de menos de 60 linhas; o detalhe vive em `docs/`.

## Registro de incidentes

[docs/incidentes.md](docs/incidentes.md)
