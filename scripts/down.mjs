import fs from 'node:fs'
import { compose, readState, stateDir, stopApps, writeState } from './lib/instance.mjs'

const purge = process.argv.includes('--purge')
const state = readState()

await stopApps(state)
writeState(state)
console.log('API, worker e front parados.')

const res = compose(['down', ...(purge ? ['-v'] : [])])
if (res.status !== 0) console.log('aviso: docker compose down falhou:', res.stderr || res.stdout)
else console.log(`Banco parado${purge ? ' e volume apagado' : ' (dados mantidos; use --purge para apagar)'}.`)

if (purge) fs.rmSync(stateDir, { recursive: true, force: true })
