// Identidade e estado de uma cópia do repositório (worktree). Tudo que é por cópia fica em <raiz>/.balcao.
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const stateDir = path.join(root, '.balcao')
export const stateFile = path.join(stateDir, 'state.json')
export const logsDir = path.join(stateDir, 'logs')
export const id = createHash('sha1').update(root).digest('hex').slice(0, 8)
export const project = `balcao-${id}`

const isWin = process.platform === 'win32'

export function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  } catch {
    return {}
  }
}

export function writeState(state) {
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n')
}

export function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell: isWin, ...opts })
  return res
}

export function runOrFail(cmd, args, opts = {}) {
  const res = run(cmd, args, { stdio: 'inherit', ...opts })
  if (res.status !== 0) throw new Error(`falhou (${res.status}): ${cmd} ${args.join(' ')}`)
}

export function compose(args, env = {}) {
  return run('docker', ['compose', '-p', project, '-f', path.join(root, 'docker-compose.yml'), ...args], {
    env: { ...process.env, ...env },
  })
}

function canListen(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.listen(port, host, () => srv.close(() => resolve(true)))
  })
}

// Há porta que aceita bind duplicado (Docker Desktop, Windows): por isso também tenta conectar.
function accepts(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host })
    socket.setTimeout(500)
    socket.once('connect', () => (socket.destroy(), resolve(true)))
    socket.once('timeout', () => (socket.destroy(), resolve(false)))
    socket.once('error', () => resolve(false))
  })
}

export async function isFree(port) {
  if (!(await canListen(port, '0.0.0.0')) || !(await canListen(port, '127.0.0.1'))) return false
  return !(await accepts(port, '127.0.0.1')) && !(await accepts(port, '::1'))
}

export async function findFreePort(start, taken = []) {
  for (let p = start; p < start + 500; p++) {
    if (!taken.includes(p) && (await isFree(p))) return p
  }
  throw new Error(`sem porta livre a partir de ${start}`)
}

export function alive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export function spawnDetached(name, cmd, args, { cwd, env }) {
  fs.mkdirSync(logsDir, { recursive: true })
  const out = fs.openSync(path.join(logsDir, `${name}.log`), 'a')
  const child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', out, out], windowsHide: true })
  child.unref()
  return child.pid
}

export async function stopPid(pid) {
  if (!alive(pid)) return
  if (isWin) {
    run('taskkill', ['/pid', String(pid), '/T', '/F'])
    return
  }
  for (const sig of ['SIGTERM', 'SIGKILL']) {
    try {
      process.kill(pid, sig)
    } catch {
      return
    }
    for (let i = 0; i < 30; i++) {
      if (!alive(pid)) return
      await new Promise((r) => setTimeout(r, 100))
    }
  }
}

export async function stopApps(state) {
  for (const name of ['web', 'worker', 'api']) {
    await stopPid(state.pids?.[name])
  }
  state.pids = {}
}
