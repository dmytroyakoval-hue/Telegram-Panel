// Извлечение строковых литералов из C#-кода бэкенда.
// Нужны только те сообщения, которые могут дойти до интерфейса
// (ошибки API, статусы задач, результаты операций). Шаблоны логов пропускаем.

import { CJK } from './segments.mjs'

const LOG_LINE = /\b(?:_?logger|Logger|_log)\s*\.\s*Log\w*\s*\(|\.Log(?:Trace|Debug|Information|Warning|Error|Critical)\s*\(/

/**
 * Разбирает C#-исходник и возвращает строковые литералы с китайским текстом.
 * Интерполированные строки ($"...{expr}...") превращаются в шаблоны с {0}, {1}, …
 * @returns {{text:string, pattern:boolean, line:number}[]}
 */
export function extractCsStrings(code) {
  const out = []
  const n = code.length
  let i = 0
  let line = 1
  const lineStarts = [0]
  for (let k = 0; k < n; k++) if (code.charCodeAt(k) === 10) lineStarts.push(k + 1)
  const lineAt = (pos) => {
    let lo = 0, hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= pos) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
  const lineText = (ln) => code.slice(lineStarts[ln - 1], lineStarts[ln] ?? n)

  while (i < n) {
    const c = code[i]
    // комментарии
    if (c === '/' && code[i + 1] === '/') {
      while (i < n && code[i] !== '\n') i++
      continue
    }
    if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2)
      i = end < 0 ? n : end + 2
      continue
    }
    // символьный литерал
    if (c === "'") {
      i++
      while (i < n && code[i] !== "'") i += code[i] === '\\' ? 2 : 1
      i++
      continue
    }
    // строковые литералы с префиксами $, @, $@, @$, а также raw """
    let j = i
    let interp = false
    let verbatim = false
    let dollars = 0
    while (code[j] === '$' || code[j] === '@') {
      if (code[j] === '$') { interp = true; dollars++ }
      else verbatim = true
      j++
    }
    if (code[j] !== '"') { i++; continue }
    // не путать с идентификатором вроде abc"…
    if (j === i && i > 0 && /[A-Za-z0-9_]/.test(code[i - 1])) { i++; continue }

    const startPos = i
    let raw = false
    let quoteLen = 1
    if (code.startsWith('"""', j)) {
      raw = true
      quoteLen = 3
      while (code[j + quoteLen] === '"') quoteLen++
    }
    let k = j + quoteLen
    const parts = [] // { lit: string } | { hole: true }
    let buf = ''
    const flush = () => { if (buf) { parts.push({ lit: buf }); buf = '' } }
    const closing = '"'.repeat(quoteLen)
    const braceOpen = raw && interp ? '{'.repeat(Math.max(dollars, 1)) : '{'
    while (k < n) {
      if (raw) {
        if (code.startsWith(closing, k)) { k += quoteLen; break }
      } else if (code[k] === '"') {
        if (verbatim && code[k + 1] === '"') { buf += '"'; k += 2; continue }
        k++
        break
      } else if (!verbatim && code[k] === '\\') {
        const e = code[k + 1]
        buf += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e
        k += 2
        continue
      } else if (code[k] === '\n' && !verbatim) {
        break // незакрытая строка — выходим
      }
      if (interp) {
        if (!raw && code[k] === '{' && code[k + 1] === '{') { buf += '{'; k += 2; continue }
        if (!raw && code[k] === '}' && code[k + 1] === '}') { buf += '}'; k += 2; continue }
        if (code.startsWith(braceOpen, k)) {
          // дырка интерполяции: пропускаем выражение с учётом вложенных скобок и строк
          flush()
          k += braceOpen.length
          let depth = 1
          while (k < n && depth > 0) {
            const ch = code[k]
            if (ch === '{') depth++
            else if (ch === '}') depth--
            else if (ch === '"') {
              k++
              while (k < n && code[k] !== '"') k += code[k] === '\\' ? 2 : 1
            } else if (ch === "'") {
              k++
              while (k < n && code[k] !== "'") k += code[k] === '\\' ? 2 : 1
            }
            k++
          }
          if (raw && braceOpen.length > 1) k += braceOpen.length - 1
          parts.push({ hole: true })
          continue
        }
      }
      buf += code[k]
      k++
    }
    flush()
    i = k

    const ln = lineAt(startPos)
    if (LOG_LINE.test(lineText(ln))) continue

    let hole = 0
    const text = parts.map((p) => (p.hole ? `{${hole++}}` : p.lit)).join('')
    if (!CJK.test(text)) continue
    const isPattern = hole > 0 || /\{\d+(?:[,:][^}]*)?\}/.test(text)
    out.push({ text: text.trim(), pattern: isPattern, line: ln })
  }
  return out
}
