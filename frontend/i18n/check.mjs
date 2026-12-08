#!/usr/bin/env node
// Проверка переводов.
//   node i18n/check.mjs                       — проверить i18n/ru.json и i18n/ru.patterns.json
//   node i18n/check.mjs <todo-часть.json> <перевод.json> [ещё переводы…]
//                                             — проверить перевод части todo (все ключи на месте,
//                                               нет запрещённых символов, подстановки сохранены)

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CJK } from './segments.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const UI_FORBIDDEN = /['"`<>{}$\\\r\n]/
const HOLES = /\{\d+(?:[,:][^}]*)?\}/g
const holes = (s) => (s.match(HOLES) ?? []).map((h) => h.replace(/[,:].*\}$/, '}')).sort()

function checkPair(key, value, kind, errors) {
  if (typeof value !== 'string') { errors.push(`нет перевода: ${key}`); return }
  if (CJK.test(value)) errors.push(`в переводе остался китайский: ${key} → ${value}`)
  if (kind === 'ui' && UI_FORBIDDEN.test(value)) errors.push(`запрещённый символ в ui-строке: ${key} → ${value}`)
  if (kind === 'pattern') {
    const a = holes(key).join(','), b = holes(value).join(',')
    if (a !== b) errors.push(`подстановки не совпадают (${a} ≠ ${b}): ${key} → ${value}`)
  }
}

const errors = []
const [todoFile, ...outFiles] = process.argv.slice(2)
if (todoFile) {
  const todo = JSON.parse(fs.readFileSync(todoFile, 'utf8'))
  const merged = {}
  for (const f of outFiles) Object.assign(merged, JSON.parse(fs.readFileSync(f, 'utf8')))
  for (const item of todo) checkPair(item.key, merged[item.key], item.kind, errors)
  const known = new Set(todo.map((x) => x.key))
  for (const k of Object.keys(merged)) if (!known.has(k)) errors.push(`лишний ключ (нет в todo, возможно искажён): ${k}`)
  console.log(`Проверено ключей: ${todo.length}, ошибок: ${errors.length}`)
} else {
  const dict = JSON.parse(fs.readFileSync(path.join(here, 'ru.json'), 'utf8'))
  const patterns = JSON.parse(fs.readFileSync(path.join(here, 'ru.patterns.json'), 'utf8'))
  // строки, найденные во фронтенде, проверяем строже — они попадают в код
  const { findSegments } = await import('./segments.mjs')
  const uiKeys = new Set()
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full)
      else if (/\.(vue|ts|js)$/.test(e.name)) for (const s of findSegments(fs.readFileSync(full, 'utf8'))) uiKeys.add(s.text)
    }
  }
  walk(path.join(here, '..', 'src'))
  for (const [k, v] of Object.entries(dict)) checkPair(k, v, uiKeys.has(k) ? 'ui' : 'server', errors)
  for (const [k, v] of Object.entries(patterns)) checkPair(k, v, 'pattern', errors)
  console.log(`ru.json: ${Object.keys(dict).length}, ru.patterns.json: ${Object.keys(patterns).length}, ошибок: ${errors.length}`)
}
for (const e of errors.slice(0, 50)) console.log('  ✗ ' + e)
if (errors.length > 50) console.log(`  … и ещё ${errors.length - 50}`)
process.exit(errors.length ? 1 : 0)
