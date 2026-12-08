// Поиск китайских фрагментов в исходниках фронтенда.
// Один и тот же алгоритм используется и при сборке (vite-plugin-ru.mjs),
// и при извлечении строк для перевода (extract.mjs), поэтому ключи словаря
// всегда совпадают с тем, что заменяется в коде.

export const CJK = /[㐀-䶿一-鿿豈-﫿]/

// Фрагмент — непрерывный кусок текста между «границами кода»:
// кавычками, угловыми и фигурными скобками, переводом строки, обратным слешем
// и началом интерполяции `${`. Внутри строкового литерала или текстового узла
// шаблона такие границы совпадают с границами самой строки.
const RUN = /(?:[^'"`<>{}\r\n\\$]|\$(?!\{))+/g

// Строка выглядит как комментарий или кусок кода, а не как текст интерфейса.
function looksLikeCode(text) {
  return (
    text.startsWith('//') ||
    text.startsWith('/*') ||
    text.startsWith('*') ||
    text.startsWith('!--') ||
    /\s\/\/\s/.test(` ${text}`)
  )
}

/**
 * Находит китайские фрагменты в тексте файла.
 * @returns {{start:number,end:number,text:string}[]} позиции обрезанного по краям текста
 */
export function findSegments(code) {
  const out = []
  RUN.lastIndex = 0
  let m
  while ((m = RUN.exec(code))) {
    let raw = m[0]
    let index = m.index
    // после нечётного числа обратных слешей первая буква — часть escape-последовательности (\n, \t)
    let slashes = 0
    while (code[index - 1 - slashes] === '\\') slashes++
    if (slashes % 2 === 1) {
      raw = raw.slice(1)
      index += 1
    }
    if (!CJK.test(raw)) continue
    const lead = raw.length - raw.trimStart().length
    const text = raw.trim()
    if (!text || looksLikeCode(text)) continue
    const start = index + lead
    out.push({ start, end: start + text.length, text })
  }
  return out
}

/** Номер строки (с 1) для позиции в тексте. */
export function lineOf(code, index) {
  let line = 1
  for (let i = 0; i < index; i++) if (code.charCodeAt(i) === 10) line++
  return line
}
