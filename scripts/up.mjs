// Sobe o Balcão desta cópia: hook do git, Postgres próprio, dependências, migrations, seed, API, worker e front.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { compose, findFreePort, logsDir, project, readState, root, run, runOrFail, spawnDetached, stateDir, stopApps, writeState } from './lib/instance.mjs'

const step = (msg) => console.log(`\n==> ${msg}`)

if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22 ou superior é necessário')
if (run('docker', ['compose', 'version']).status !== 0) throw new Error('docker compose não encontrado')

const state = readState()
state.pids ??= {}
state.installed ??= {}

step('Hook de pré-commit')
if (run('git', ['rev-parse', '--git-dir']).status === 0) {
  runOrFail('git', ['config', 'core.hooksPath', '.githooks'])
  console.log('core.hooksPath = .githooks (tipos e lint antes de cada commit)')
}

step('Parando API, worker e front da subida anterior (se houver)')
await stopApps(state)

step('Portas')
const taken = []
const ports = {}
for (const [name, start] of [['api', 4000], ['web', 5173], ['db', 5433]]) {
  const previous = state.ports?.[name]
  if (name === 'db' && previous && compose(['ps', '-q', 'db']).stdout.trim()) {
    ports.db = previous // o container desta cópia já está no ar com essa porta
  } else {
    ports[name] = await findFreePort(start, taken)
  }
  taken.push(ports[name])
}
state.ports = ports
writeState(state)

step(`Postgres (projeto docker compose ${project})`)
// Se o Docker recusar a porta (alocada por outro container), tenta a próxima.
for (let attempt = 0; ; attempt++) {
  const upDb = compose(['up', '-d', '--wait'], { BALCAO_DB_PORT: String(ports.db) })
  if (upDb.status === 0) break
  const log = upDb.stderr || upDb.stdout
  if (attempt >= 20 || !/port is already allocated|address already in use/i.test(log)) throw new Error(`docker compose up falhou:\n${log}`)
  compose(['down'])
  ports.db = await findFreePort(ports.db + 1, Object.values(ports))
  state.ports = ports
  writeState(state)
}

const uploadDir = path.join(stateDir, 'uploads')
fs.mkdirSync(uploadDir, { recursive: true })
const apiUrl = `http://localhost:${ports.api}`
const webUrl = `http://localhost:${ports.web}`
const databaseUrl = `postgresql://balcao:balcao@localhost:${ports.db}/balcao`

step('api/.env')
const jwtSecret = (state.jwtSecret ??= createHash('sha1').update(`${project}-${Date.now()}`).digest('hex'))
fs.writeFileSync(
  path.join(root, 'api', '.env'),
  [
    `DATABASE_URL=${databaseUrl}`,
    `JWT_SECRET=${jwtSecret}`,
    'AI_MODE=fake',
    'OPENAI_API_KEY=',
    `UPLOAD_DIR=${uploadDir}`,
    `PORT=${ports.api}`,
    'TRIAGE_INTERVAL_MS=2000',
    `CORS_ORIGIN=${webUrl},http://127.0.0.1:${ports.web}`,
    '',
  ].join('\n'),
)
writeState(state)

step('Dependências (npm ci, respeitando o lockfile)')
for (const dir of ['.', 'api', 'web']) {
  const lock = path.join(root, dir, 'package-lock.json')
  const hash = createHash('sha1').update(fs.readFileSync(lock)).digest('hex')
  if (state.installed[dir] === hash && fs.existsSync(path.join(root, dir, 'node_modules'))) continue
  runOrFail('npm', ['ci', '--no-audit', '--no-fund'], { cwd: path.join(root, dir) })
  state.installed[dir] = hash
  writeState(state)
}

step('Prisma: generate, migrate deploy e seed')
const apiDir = path.join(root, 'api')
const prismaBin = path.join(apiDir, 'node_modules', 'prisma', 'build', 'index.js')
const dbEnv = { ...process.env, DATABASE_URL: databaseUrl }
runOrFail('node', [prismaBin, 'generate'], { cwd: apiDir, env: dbEnv })
runOrFail('node', [prismaBin, 'migrate', 'deploy'], { cwd: apiDir, env: dbEnv })
runOrFail('node', ['--env-file=.env', '--import', 'tsx', 'prisma/seed.ts'], { cwd: apiDir, env: dbEnv })

step('API, worker e front')
fs.rmSync(logsDir, { recursive: true, force: true })
const nodeApi = ['--env-file=.env', '--import', 'tsx']
state.pids.api = spawnDetached('api', process.execPath, [...nodeApi, 'src/main.ts'], { cwd: apiDir, env: process.env })
state.pids.worker = spawnDetached('worker', process.execPath, [...nodeApi, 'src/jobs/triage-worker.ts'], { cwd: apiDir, env: process.env })
state.pids.web = spawnDetached(
  'web',
  process.execPath,
  [path.join(root, 'web', 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(ports.web), '--strictPort'],
  { cwd: path.join(root, 'web'), env: { ...process.env, VITE_API_URL: apiUrl } },
)
writeState(state)

async function waitFor(name, url, ok = (r) => r.ok) {
  for (let i = 0; i < 120; i++) {
    try {
      if (ok(await fetch(url))) return
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  const log = path.join(logsDir, `${name}.log`)
  const tail = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').slice(-15).join('\n') : '(sem log)'
  throw new Error(`${name} não respondeu em ${url}. Últimas linhas de ${log}:\n${tail}`)
}
await waitFor('api', `${apiUrl}/api/health`)
await waitFor('web', webUrl)

console.log(`
Balcão no ar (cópia ${project})
  API:      ${apiUrl}   (health: ${apiUrl}/api/health)
  Front:    ${webUrl}
  Banco:    ${databaseUrl}
  Anexos:   ${uploadDir}
  Logs:     ${logsDir}
  Contas:   admin@balcao.dev / Admin@123 · agente@balcao.dev / Agente@123 · cliente@balcao.dev / Cliente@123
Derrubar:   bash scripts/down.sh`)
