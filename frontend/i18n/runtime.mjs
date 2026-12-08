// Перевод «на лету» в браузере — страховка для того, что не перевелось при сборке:
// сообщения сервера (ошибки, статусы задач), строки из пропущенных файлов,
// новые строки upstream, которых ещё нет в словаре.
//
// Следит за DOM и заменяет китайский текст в текстовых узлах и атрибутах.
// Пропущенные фразы копятся в window.__tpRuMissing — их удобно добавить в словарь.

import dict from './ru.json'
import extra from './ru.extra.json'
import patternSource from './ru.patterns.json'
import './ru.css'

import { CJK, createTranslator } from './translate.mjs'

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT'])

const { _comment, ...extraEntries } = extra
const { translate, missing } = createTranslator({ ...extraEntries, ...dict }, patternSource)
if (typeof window !== 'undefined') window.__tpRuMissing = missing

// --- DOM -------------------------------------------------------------------
function skipNode(el) {
  for (let n = el; n; n = n.parentElement) {
    if (SKIP_TAGS.has(n.tagName) || n.isContentEditable) return true
  }
  return false
}

function translateTextNode(node) {
  const value = node.nodeValue
  if (!value || !CJK.test(value)) return
  if (node.parentElement && skipNode(node.parentElement)) return
  const out = translate(value)
  if (out !== value) node.nodeValue = out
}

function translateAttrs(el) {
  for (const name of ATTRS) {
    const value = el.getAttribute(name)
    if (value && CJK.test(value)) {
      const out = translate(value)
      if (out !== value) el.setAttribute(name, out)
    }
  }
}

// Значение в заблокированном поле — это подпись (например, имя встроенной конфигурации API).
// Vue пишет его через свойство value уже после вставки в DOM, поэтому перехватываем сеттер.
// Редактируемые поля не трогаем, чтобы не изменить данные пользователя.
function patchReadonlyInputs() {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
  if (!desc?.set || !desc.get) return
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    configurable: true,
    enumerable: desc.enumerable,
    get: desc.get,
    set(v) {
      if ((this.disabled || this.readOnly) && typeof v === 'string' && CJK.test(v)) v = translate(v)
      desc.set.call(this, v)
    },
  })
}

function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return translateTextNode(root)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  if (SKIP_TAGS.has(root.tagName)) return
  translateAttrs(root)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateTextNode(n)
    else translateAttrs(n)
  }
}

function start() {
  patchReadonlyInputs()
  translateTree(document.documentElement)
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') translateTextNode(m.target)
      else if (m.type === 'attributes') translateAttrs(m.target)
      else for (const n of m.addedNodes) translateTree(n)
    }
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  })

  for (const name of ['alert', 'confirm', 'prompt']) {
    const original = window[name].bind(window)
    window[name] = (message, ...rest) => original(translate(String(message ?? '')), ...rest)
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}
