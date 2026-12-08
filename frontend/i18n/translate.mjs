// Логика перевода строки по словарю и шаблонам — без DOM, чтобы её можно было тестировать в Node.

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const PUNCT_TAIL = /[\s：:。.！!？?，,；;、]+$/
const HOLE = /^\{(\d+)(?:[,:][^}]*)?\}$/

export { CJK }

/** @param {Record<string,string>} dict  @param {Record<string,string>} patternSource */
export function createTranslator(dict, patternSource) {
  // --- словарь точных совпадений ---------------------------------------------
  const exact = new Map()
  for (const [k, v] of Object.entries(dict)) if (typeof v === 'string') exact.set(k, v)
  // вариант ключа без хвостовой пунктуации («失败：» → «失败»), если такого ключа нет
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v !== 'string') continue
    const bare = k.replace(PUNCT_TAIL, '')
    if (bare && bare !== k && !exact.has(bare)) exact.set(bare, v.replace(PUNCT_TAIL, ''))
  }

  // --- шаблоны сообщений сервера: «已导入 {0} 个账号» -------------------------
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const patterns = Object.entries(patternSource)
    .filter(([, ru]) => typeof ru === 'string')
    .map(([zh, ru]) => {
      const parts = zh.split(/(\{\d+(?:[,:][^}]*)?\})/)
      const holes = []
      let re = '^'
      let anchor = ''
      for (const part of parts) {
        const m = part.match(HOLE)
        if (m) {
          holes.push(Number(m[1]))
          re += '([\\s\\S]*?)'
        } else {
          re += escapeRe(part)
          if (part.length > anchor.length) anchor = part
        }
      }
      return { re: new RegExp(re + '$'), holes, ru, anchor, weight: zh.length - holes.length * 3 }
    })
    .sort((a, b) => b.weight - a.weight)

  function matchPattern(text, depth) {
    for (const p of patterns) {
      if (p.anchor && !text.includes(p.anchor)) continue
      const m = p.re.exec(text)
      if (!m) continue
      const values = {}
      p.holes.forEach((n, i) => {
        values[n] = depth < 2 ? translate(m[i + 1], depth + 1) : m[i + 1]
      })
      return p.ru.replace(/\{(\d+)(?:[,:][^}]*)?\}/g, (all, n) => (n in values ? values[n] : all))
    }
    return null
  }

  const lookup = (text, depth) => exact.get(text) ?? matchPattern(text, depth)

  // --- разбор по пунктуации: «失败：timeout» → «Ошибка: timeout» --------------
  const SEP = /(\s*[：:，,。；;！!？?、（）()【】「」“”\[\]|·\n]+\s*)/
  const PUNCT_MAP = {
    '：': ': ', '，': ', ', '。': '. ', '；': '; ', '！': '! ', '？': '? ', '、': ', ',
    '（': ' (', '）': ')', '【': '«', '】': '»', '「': '«', '」': '»', '“': '«', '”': '»',
  }
  const normalizePunct = (sep) => {
    const t = sep.trim()
    if (!t) return sep
    let out = ''
    for (const ch of t) out += PUNCT_MAP[ch] ?? ch
    return out
  }

  const missing = new Set()

  function translateByParts(core, depth) {
    const pieces = core.split(SEP)
    if (pieces.length < 2) return null
    let hits = 0
    const out = pieces.map((piece, i) => {
      if (i % 2 === 1) return piece
      if (!CJK.test(piece)) return piece
      const t = lookup(piece.trim(), depth)
      if (t == null) { missing.add(piece.trim()); return piece }
      hits++
      return t
    })
    if (!hits) return null
    return out
      .map((piece, i) => (i % 2 === 1 ? normalizePunct(piece) : piece))
      .join('')
      .replace(/ {2,}/g, ' ')
      .replace(/ ([,.;:!?)])/g, '$1')
      .trim()
  }

  function translate(text, depth = 0) {
    if (!text || !CJK.test(text)) return text
    const core = text.trim()
    const lead = text.slice(0, text.length - text.trimStart().length)
    const trail = text.slice(text.trimEnd().length)
    let out = lookup(core, depth) ?? translateByParts(core, depth)
    if (out == null) {
      missing.add(core)
      return text
    }
    return lead + out + trail
  }

  return { translate, missing }
}
