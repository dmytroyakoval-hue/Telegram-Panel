#!/usr/bin/env node
// Добавляет готовые переводы в словари.
//   node i18n/merge.mjs перевод1.json [перевод2.json …]
// Файл перевода — { "китайский ключ": "русский перевод" }. Тип ключа (ui / server / pattern)
// берётся из i18n/todo.json, поэтому сначала запустите extract.mjs.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const todo = read(path.join(here, 'todo.json'))
const kind = new Map(todo.map((x) => [x.key, x.kind]))
const dictPath = path.join(here, 'ru.json')
const patternsPath = path.join(here, 'ru.patterns.json')
const dict = fs.existsSync(dictPath) ? read(dictPath) : {}
const patterns = fs.existsSync(patternsPath) ? read(patternsPath) : {}

let added = 0
const unknown = []
for (const file of process.argv.slice(2)) {
  for (const [key, value] of Object.entries(read(file))) {
    const k = kind.get(key)
    if (!k) { unknown.push(key); continue }
    if (k === 'pattern') patterns[key] = value
    else dict[key] = value
    added++
  }
}

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
fs.writeFileSync(dictPath, JSON.stringify(sorted(dict), null, 2) + '\n')
fs.writeFileSync(patternsPath, JSON.stringify(sorted(patterns), null, 2) + '\n')
console.log(`Добавлено: ${added}. Ключей нет в todo.json: ${unknown.length}`)
for (const k of unknown.slice(0, 20)) console.log('  ? ' + k)
