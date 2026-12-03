// Orquestrador dos gates: roda todas as verificações (sem parar na primeira falha) e termina com a lista
// de violações, uma por linha: "<ID da regra> <arquivo>". Sai com código 1 se qualquer regra falhar.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkArchitecture } from './arch.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const bin = (...p) => path.join(root, ...p)
const argv = process.argv.slice(2)
const onlyIdx = argv.indexOf('--only')
const only = (argv.find((a) => a.startsWith('--only='))?.slice(7) ?? (onlyIdx >= 0 ? argv[onlyIdx + 1] : '') ?? '')
  .split(',')
  .filter(Boolean)
const verbose = argv.includes('--verbose')

function exec(args, cwd = root) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', (err) => resolve({ code: 1, out: String(err) }))
    child.on('close', (code) => resolve({ code: code ?? 1, out }))
  })
}

function installIfMissing() {
  const needs = [['.', 'node_modules/eslint'], ['api', 'node_modules/vitest'], ['web', 'node_modules/typescript']]
  return needs.filter(([dir, probe]) => !fs.existsSync(bin(dir, probe))).map(([dir]) => dir)
}

async function prepare() {
  for (const dir of installIfMissing()) {
    console.log(`(instalando dependências de ${dir} com npm ci)`)
    const res = await exec([process.env.npm_execpath ?? bin('node_modules/npm/bin/npm-cli.js'), 'ci', '--no-audit', '--no-fund'], bin(dir))
    if (res.code !== 0) await new Promise((r) => spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--no-audit', '--no-fund'], { cwd: bin(dir), stdio: 'inherit', shell: process.platform === 'win32' }).on('close', r))
  }
  if (!fs.existsSync(bin('api/node_modules/.prisma/client/index.d.ts'))) {
    await exec([bin('api/node_modules/prisma/build/index.js'), 'generate'], bin('api'))
  }
}

const tscGate = (id, dir) => async () => {
  const res = await exec([bin('node_modules/typescript/bin/tsc'), '--noEmit', '--pretty', 'false', '-p', `${dir}/tsconfig.json`])
  const found = [...res.out.matchAll(/^(.+?)\(\d+,\d+\): error (TS\d+: .*)$/gm)].map((m) => ({ file: m[1].replaceAll('\\', '/'), detail: m[2] }))
  if (res.code !== 0 && !found.length) found.push({ file: `${dir}/tsconfig.json`, detail: res.out.trim().split('\n')[0] })
  return { id, found, out: res.out }
}

const gates = {
  G1: async () => {
    const parts = await Promise.all([tscGate('G1', 'api')(), tscGate('G1', 'web')()])
    return { id: 'G1', found: parts.flatMap((p) => p.found), out: parts.map((p) => p.out).join('\n') }
  },
  G2: async () => {
    const res = await exec([bin('node_modules/eslint/bin/eslint.js'), '--format', 'json', '--max-warnings', '0', 'api', 'web'])
    let found = []
    try {
      const results = JSON.parse(res.out.slice(res.out.indexOf('[')))
      found = results
        .filter((r) => r.messages.length)
        .map((r) => ({ file: path.relative(root, r.filePath).replaceAll('\\', '/'), detail: `${r.messages[0].ruleId ?? 'erro'}: ${r.messages[0].message}` }))
    } catch {
      if (res.code !== 0) found = [{ file: 'eslint.config.mjs', detail: `eslint falhou: ${res.out.trim().split('\n')[0]}` }]
    }
    return { id: 'G2', found, out: res.out }
  },
  G3: async () => {
    const outFile = path.join(os.tmpdir(), `balcao-vitest-${process.pid}.json`)
    const res = await exec([bin('api/node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile=${outFile}`], bin('api'))
    let found = []
    try {
      const report = JSON.parse(fs.readFileSync(outFile, 'utf8'))
      found = report.testResults.filter((t) => t.status !== 'passed').map((t) => ({ file: path.relative(root, t.name).replaceAll('\\', '/'), detail: 'teste falhou' }))
    } catch {
      if (res.code !== 0) found = [{ file: 'api/vitest.config.mts', detail: 'vitest não gerou relatório' }]
    }
    fs.rmSync(outFile, { force: true })
    if (res.code !== 0 && !found.length) found = [{ file: 'api/vitest.config.mts', detail: 'vitest falhou' }]
    return { id: 'G3', found, out: res.out }
  },
  G10: async () => {
    const res = await exec([bin('node_modules/knip/bin/knip.js'), '--reporter', 'json', '--no-progress', '-W', 'api', '-W', 'web'])
    const found = []
    try {
      const report = JSON.parse(res.out.slice(res.out.indexOf('{')))
      for (const f of report.files ?? []) found.push({ file: f, detail: 'arquivo sem uso' })
      for (const issue of report.issues ?? []) {
        for (const d of [...(issue.dependencies ?? []), ...(issue.devDependencies ?? [])]) found.push({ file: issue.file, detail: d.name, extra: d.name })
        for (const e of issue.exports ?? []) found.push({ file: issue.file, detail: `export sem uso: ${e.name}` })
        for (const t of issue.types ?? []) found.push({ file: issue.file, detail: `tipo sem uso: ${t.name}` })
      }
    } catch {
      if (res.code !== 0) found.push({ file: 'knip.json', detail: `knip falhou: ${res.out.trim().split('\n')[0]}` })
    }
    return { id: 'G10', found, out: res.out }
  },
}

const KNOWN = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12', 'G13']
const unknown = only.filter((id) => !KNOWN.includes(id))
if (unknown.length) {
  console.error(`gate desconhecido em --only: ${unknown.join(', ')} (válidos: ${KNOWN.join(' ')})`)
  process.exit(2)
}

await prepare()
const wanted = (id) => !only.length || only.includes(id)
const ARCH_IDS = ['G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G11', 'G12', 'G13']
const NAMES = {
  G1: 'tipos (tsc)', G2: 'lint (eslint)', G3: 'testes unitários (vitest)', G4: 'http sem prisma/repositórios', G5: 'env só em config/',
  G6: 'services sem express/http', G7: 'openai só em integrations/', G8: 'web sem importar api/', G9: 'sem ciclos', G10: 'código morto (knip)',
  G11: 'sem endereço fixo', G12: 'um único PrismaClient', G13: 'sem supressões',
}

const runners = []
for (const id of ['G1', 'G2', 'G3', 'G10']) if (wanted(id)) runners.push(gates[id]())
const archRun = ARCH_IDS.some(wanted) ? Promise.resolve().then(() => checkArchitecture(root)) : Promise.resolve([])
const results = await Promise.all(runners)
const archViolations = (await archRun).filter((v) => wanted(v.rule))

const lines = []
const status = {}
for (const r of results) {
  status[r.id] = r.found.length
  for (const f of r.found) lines.push({ rule: r.id, file: f.file, detail: f.detail, extra: f.extra })
  if (verbose && r.found.length) console.log(`--- saída de ${r.id} ---\n${r.out}`)
}
for (const id of ARCH_IDS.filter(wanted)) status[id] = archViolations.filter((v) => v.rule === id).length
for (const v of archViolations) lines.push(v)

// Trava contra "passou porque nada rodou": todo gate pedido precisa ter reportado um resultado.
const missing = (only.length ? only : KNOWN).filter((id) => !(id in status))
if (missing.length) {
  console.error(`gates sem resultado: ${missing.join(', ')}`)
  process.exit(2)
}

const order = (id) => Number(id.slice(1))
for (const id of Object.keys(status).sort((a, b) => order(a) - order(b))) {
  console.log(`${status[id] ? 'FALHOU' : 'ok    '} ${id.padEnd(4)} ${NAMES[id]}${status[id] ? ` (${status[id]})` : ''}`)
}

const seen = new Set()
const unique = lines
  .sort((a, b) => order(a.rule) - order(b.rule) || a.file.localeCompare(b.file))
  .filter((l) => {
    const key = `${l.rule} ${l.file} ${l.extra ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

if (unique.length) {
  console.log(`\nVIOLAÇÕES (${unique.length}):`)
  for (const l of unique) console.log(`${l.rule} ${l.file}${l.extra ? ` ${l.extra}` : ''}${l.detail && !l.extra ? `  # ${l.detail.replace(/\s+/g, ' ').slice(0, 110)}` : ''}`)
  console.log('\nGates FALHARAM.')
  process.exit(1)
}
console.log('\nTodos os gates passaram.')
