// Gates de arquitetura (G4..G9) e regras próprias (G11..G13), por análise da AST do TypeScript.
// Cobre import, import type, export ... from, import(), require(), import x = require() e import('x').Tipo.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const EXT = ['.ts', '.tsx', '.mts', '.cts']
const SKIP = new Set(['node_modules', 'dist', '.balcao', '.git'])

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (EXT.includes(path.extname(entry.name))) out.push(full)
  }
  return out
}

function strLiteral(node) {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null
}

function isProcess(node) {
  return (
    (ts.isIdentifier(node) && node.text === 'process') ||
    (ts.isPropertyAccessExpression(node) && node.name.text === 'process')
  )
}

function isImportMeta(node) {
  return ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword
}

function bindsEnv(pattern) {
  return pattern.elements.some((el) => (el.propertyName ?? el.name).getText() === 'env')
}

function analyze(file) {
  const text = fs.readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const imports = []
  const envUses = []
  const literals = []
  const newClients = []

  for (const ref of sf.typeReferenceDirectives) imports.push(ref.fileName)

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = strLiteral(node.moduleSpecifier)
      if (spec) imports.push(spec)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const spec = strLiteral(node.moduleReference.expression)
      if (spec) imports.push(spec)
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression
      const isRequire = ts.isIdentifier(callee) && callee.text === 'require'
      if ((isRequire || callee.kind === ts.SyntaxKind.ImportKeyword) && node.arguments.length) {
        const spec = strLiteral(node.arguments[0])
        if (spec) imports.push(spec)
      }
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      const spec = strLiteral(node.argument.literal)
      if (spec) imports.push(spec)
    }

    if (ts.isPropertyAccessExpression(node) && node.name.text === 'env' && (isProcess(node.expression) || isImportMeta(node.expression))) envUses.push(node)
    if (ts.isElementAccessExpression(node) && strLiteral(node.argumentExpression) === 'env' && (isProcess(node.expression) || isImportMeta(node.expression))) envUses.push(node)
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectBindingPattern(node.name) && (isProcess(node.initializer) || isImportMeta(node.initializer)) && bindsEnv(node.name)) envUses.push(node)

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      literals.push(node.text)
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'PrismaClient') newClients.push(node)

    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { text, imports, envUses, literals, newClients }
}

function resolveLocal(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec)
  const stripped = base.replace(/\.(m|c)?jsx?$/, '')
  for (const cand of [base, ...EXT.map((e) => base + e), ...EXT.map((e) => stripped + e), ...EXT.map((e) => path.join(base, 'index' + e))]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
  }
  return null
}

const within = (target, dir) => target === dir || target.startsWith(dir + path.sep)
const isPkg = (spec, ...names) => names.some((n) => spec === n || spec.startsWith(n + '/'))

function findCycles(files, graph) {
  let index = 0
  const stack = []
  const state = new Map()
  const cycles = []
  const strong = (v) => {
    state.set(v, { index, low: index, on: true })
    index++
    stack.push(v)
    for (const w of graph.get(v) ?? []) {
      if (!state.has(w)) {
        strong(w)
        state.get(v).low = Math.min(state.get(v).low, state.get(w).low)
      } else if (state.get(w).on) {
        state.get(v).low = Math.min(state.get(v).low, state.get(w).index)
      }
    }
    if (state.get(v).low === state.get(v).index) {
      const comp = []
      let w
      do {
        w = stack.pop()
        state.get(w).on = false
        comp.push(w)
      } while (w !== v)
      if (comp.length > 1 || (graph.get(v) ?? new Set()).has(v)) cycles.push(comp)
    }
  }
  for (const f of files) if (!state.has(f)) strong(f)
  return cycles
}

export function checkArchitecture(root) {
  const rel = (f) => path.relative(root, f).split(path.sep).join('/')
  const apiDir = path.join(root, 'api')
  const webDir = path.join(root, 'web')
  const apiSrc = path.join(apiDir, 'src')
  const webSrc = path.join(webDir, 'src')
  const apiHttp = path.join(apiSrc, 'http')
  const apiRepos = path.join(apiSrc, 'repositories')
  const apiServices = path.join(apiSrc, 'services')
  const apiIntegrations = path.join(apiSrc, 'integrations')
  const apiConfig = path.join(apiSrc, 'config')
  const webConfig = path.join(webSrc, 'config')

  const violations = []
  const add = (rule, file, detail = '') => violations.push({ rule, file: rel(file), detail })

  const files = [...walk(apiDir), ...walk(webDir)]
  const info = new Map(files.map((f) => [f, analyze(f)]))
  const resolved = (f, spec) => (spec.startsWith('.') ? path.resolve(path.dirname(f), spec) : null)

  for (const [file, data] of info) {
    for (const spec of data.imports) {
      const target = resolved(file, spec)
      if (within(file, apiHttp) && (isPkg(spec, '@prisma', '.prisma') || (target && within(target, apiRepos)))) add('G4', file, `importa ${spec}`)
      if (within(file, apiServices) && (isPkg(spec, 'express', 'multer', 'express-serve-static-core', '@types/express', '@types/multer') || (target && within(target, apiHttp)))) add('G6', file, `importa ${spec}`)
      if (isPkg(spec, 'openai') && !within(file, apiIntegrations)) add('G7', file, `importa ${spec}`)
      if (within(file, webDir) && ((target && within(target, apiDir)) || spec === 'api' || spec.startsWith('api/'))) add('G8', file, `importa ${spec}`)
    }

    const inApiSrc = within(file, apiSrc)
    const inWebSrc = within(file, webSrc)
    if (data.envUses.length && ((inApiSrc && !within(file, apiConfig)) || (inWebSrc && !within(file, webConfig)))) add('G5', file, 'lê variável de ambiente fora de config/')

    // Regras próprias
    if ((inApiSrc && !within(file, apiConfig)) || (inWebSrc && !within(file, webConfig))) {
      const bad = data.literals.find((s) => /(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?|(^|[\s'"`])\/tmp\//.test(s))
      if (bad) add('G11', file, `endereço ou caminho fixo: ${bad.trim().slice(0, 40)}`)
    }
    if (inApiSrc && data.newClients.length && file !== path.join(apiRepos, 'prisma.ts')) add('G12', file, 'new PrismaClient fora de repositories/prisma.ts')
    if ((inApiSrc || inWebSrc) && /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(data.text)) add('G13', file, 'comentário de supressão')
  }

  // G9: ciclos em api/src e web/src (imports só de tipo contam)
  for (const srcDir of [apiSrc, webSrc]) {
    const nodes = files.filter((f) => within(f, srcDir))
    const graph = new Map()
    for (const f of nodes) {
      const deps = new Set()
      for (const spec of info.get(f).imports) {
        if (!spec.startsWith('.')) continue
        const target = resolveLocal(f, spec)
        if (target && within(target, srcDir)) deps.add(target)
      }
      graph.set(f, deps)
    }
    for (const comp of findCycles(nodes, graph)) {
      const names = comp.map((f) => path.basename(f)).sort().join(' <-> ')
      for (const f of comp) add('G9', f, `ciclo entre ${names}`)
    }
  }

  return violations
}
