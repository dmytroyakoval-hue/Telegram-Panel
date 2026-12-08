// Vite-плагин русской локализации Telegram-Panel.
//
// Исходники upstream не меняются: при сборке китайские фрагменты в .vue/.ts
// заменяются на перевод из i18n/ru.json. Всё, что не попало в словарь,
// плюс сообщения сервера переводит в браузере i18n/runtime.mjs.
//
// Отключить (собрать оригинальный китайский интерфейс): PANEL_LOCALE=zh pnpm build

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findSegments } from './segments.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(here, '..', 'src')
const mainFile = path.join(srcRoot, 'main.ts')
const dictFile = path.join(here, 'ru.json')
const configFile = path.join(here, 'ru.config.json')
const UNSAFE_IN_CODE = /['"`<>{}$\\\r\n]/

const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})

export default function telegramPanelRu(options = {}) {
  const enabled = options.enabled ?? (process.env.PANEL_LOCALE ?? 'ru') !== 'zh'
  let dict = {}
  let keep = new Set()
  let skip = new Set()
  let overrides = new Map()

  const load = () => {
    dict = readJson(dictFile)
    const config = readJson(configFile)
    keep = new Set(config.keepLiterals ?? [])
    skip = new Set((config.skipFiles ?? []).map((f) => path.resolve(here, '..', f)))
    overrides = new Map(
      Object.entries(config.fileOverrides ?? {}).map(([f, map]) => [path.resolve(here, '..', f), map]),
    )
    contextOverrides = (config.contextOverrides ?? []).map((o) => ({ ...o, file: path.resolve(here, '..', o.file) }))
  }
  let contextOverrides = []

  const translateSource = (code, file) => {
    const segments = findSegments(code)
    const local = overrides.get(file) ?? {}
    const byContext = contextOverrides.filter((o) => o.file === file)
    let out = code
    for (let i = segments.length - 1; i >= 0; i--) {
      const { start, end, text } = segments[i]
      if (keep.has(text)) continue
      const before = byContext.length ? code.slice(Math.max(0, start - 160), start) : ''
      const ctx = byContext.find((o) => o.text === text && before.includes(o.before))
      const ru = ctx?.ru ?? local[text] ?? dict[text]
      if (typeof ru !== 'string' || UNSAFE_IN_CODE.test(ru)) continue
      // в китайском текст пишется вплотную к вставке значения ({{ x }}, ${x}); в русском нужен пробел
      let value = ru
      if (value && /[\p{L}\p{N}»)]$/u.test(value) && (code[end] === '$' || code[end] === '{')) value += ' '
      if (value.endsWith(':') && (code[end] === '$' || code[end] === '{' || code[end] === '<')) value += ' '
      if (value && /^[\p{L}\p{N}«(]/u.test(value) && code[start - 1] === '}') value = ' ' + value
      out = out.slice(0, start) + value + out.slice(end)
    }
    return out
  }

  return {
    name: 'telegram-panel-ru',
    enforce: 'pre',

    buildStart() {
      load()
      if (enabled) {
        this.addWatchFile(dictFile)
        this.addWatchFile(configFile)
      }
    },

    configureServer(server) {
      if (!enabled) return
      server.watcher.add([dictFile, configFile, path.join(here, 'ru.patterns.json')])
      server.watcher.on('change', (file) => {
        if (file === dictFile || file === configFile || file.endsWith('ru.patterns.json')) {
          load()
          server.moduleGraph.invalidateAll()
          server.ws.send({ type: 'full-reload' })
        }
      })
    },

    transformIndexHtml(html) {
      if (!enabled) return html
      return html.replace('<html lang="zh-CN">', '<html lang="ru">')
    },

    transform(code, id) {
      if (!enabled) return null
      if (id.includes('?')) return null // под-блоки .vue уже обработаны в исходном файле
      const file = path.normalize(id)
      if (!file.startsWith(srcRoot + path.sep) || !/\.(vue|ts|js)$/.test(file)) return null

      let out = skip.has(file) ? code : translateSource(code, file)
      out = out.replaceAll("toLocaleString('zh-CN'", "toLocaleString('ru-RU'")

      if (file === mainFile) {
        out = out.replace("'element-plus/es/locale/lang/zh-cn'", "'element-plus/es/locale/lang/ru'")
        out = `import '../i18n/runtime.mjs'\n${out}`
      }
      return out === code ? null : { code: out, map: null }
    },
  }
}
