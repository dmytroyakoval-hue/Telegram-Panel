#!/usr/bin/env node
// Собирает все китайские строки интерфейса и бэкенда и сравнивает их со словарём.
//
//   node i18n/extract.mjs            — статистика + i18n/todo.json со строками без перевода
//   node i18n/extract.mjs --prune    — дополнительно удалить из словаря ключи, которых больше нет в коде
//
// todo.json: [{ key, kind: "ui" | "server" | "pattern", ctx: ["файл:строка: фрагмент", …] }]

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findSegments, lineOf } from './segments.mjs'
import { extractCsStrings } from './csharp.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const frontendRoot = path.resolve(here, '..')
const repoRoot = path.resolve(frontendRoot, '..')
const config = JSON.parse(fs.readFileSync(path.join(here, 'ru.config.json'), 'utf8'))
const dictPath = path.join(here, 'ru.json')
const patternsPath = path.join(here, 'ru.patterns.json')
const readJson = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {})
const dict = readJson(dictPath)
const patterns = readJson(patternsPath)

function walk(dir, exts, acc = []) {
  if (!fs.existsSync(dir)) return acc
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'bin', 'obj', 'dist', 'wwwroot'].includes(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, exts, acc)
    else if (exts.includes(path.extname(entry.name))) acc.push(full)
  }
  return acc
}

const found = new Map() // key -> { kind, ctx: [] }
const add = (key, kind, ctx) => {
  if (!key) return
  const item = found.get(key) ?? { kind, ctx: [] }
  // ui важнее server: такой ключ используется и при сборке
  if (kind === 'ui') item.kind = 'ui'
  if (item.ctx.length < 2) item.ctx.push(ctx)
  found.set(key, item)
}

// 1. Фронтенд
for (const file of walk(path.join(frontendRoot, 'src'), ['.vue', '.ts', '.js'])) {
  const code = fs.readFileSync(file, 'utf8')
  const rel = path.relative(frontendRoot, file)
  const lines = code.split('\n')
  for (const seg of findSegments(code)) {
    const ln = lineOf(code, seg.start)
    add(seg.text, 'ui', `${rel}:${ln}: ${lines[ln - 1].trim().slice(0, 200)}`)
  }
}

// 2. Бэкенд (сообщения, которые сервер отдаёт в интерфейс)
for (const root of config.serverRoots) {
  for (const file of walk(path.resolve(frontendRoot, root), ['.cs'])) {
    const code = fs.readFileSync(file, 'utf8')
    const rel = path.relative(repoRoot, file)
    const lines = code.split('\n')
    for (const s of extractCsStrings(code)) {
      add(s.text, s.pattern ? 'pattern' : 'server', `${rel}:${s.line}: ${lines[s.line - 1].trim().slice(0, 200)}`)
    }
  }
}

const has = (key, kind) => (kind === 'pattern' ? key in patterns : key in dict)
const todo = []
const counts = { ui: 0, server: 0, pattern: 0 }
const done = { ui: 0, server: 0, pattern: 0 }
for (const [key, item] of found) {
  counts[item.kind]++
  if (has(key, item.kind)) done[item.kind]++
  else todo.push({ key, kind: item.kind, ctx: item.ctx })
}

fs.writeFileSync(path.join(here, 'todo.json'), JSON.stringify(todo, null, 2) + '\n')

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 100)
console.log('Строк в коде / переведено:')
console.log(`  интерфейс:          ${counts.ui} / ${done.ui} (${pct(done.ui, counts.ui)}%)`)
console.log(`  сервер, точные:     ${counts.server} / ${done.server} (${pct(done.server, counts.server)}%)`)
console.log(`  сервер, шаблоны:    ${counts.pattern} / ${done.pattern} (${pct(done.pattern, counts.pattern)}%)`)
console.log(`Без перевода: ${todo.length} → i18n/todo.json`)

if (process.argv.includes('--prune')) {
  let removed = 0
  for (const key of Object.keys(dict)) if (!found.has(key) || found.get(key).kind === 'pattern') { delete dict[key]; removed++ }
  for (const key of Object.keys(patterns)) if (!found.has(key) || found.get(key).kind !== 'pattern') { delete patterns[key]; removed++ }
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, 'zh')))
  fs.writeFileSync(dictPath, JSON.stringify(sorted(dict), null, 2) + '\n')
  fs.writeFileSync(patternsPath, JSON.stringify(sorted(patterns), null, 2) + '\n')
  console.log(`Удалено устаревших ключей: ${removed}`)
}
