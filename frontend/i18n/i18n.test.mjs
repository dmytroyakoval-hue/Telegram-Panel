// node --test i18n/
import test from 'node:test'
import assert from 'node:assert/strict'
import { findSegments } from './segments.mjs'
import { extractCsStrings } from './csharp.mjs'
import { createTranslator } from './translate.mjs'

test('findSegments: шаблон, атрибуты, строки и интерполяция', () => {
  const code = `<el-button title="刷新页面">保存</el-button>
<span>共 {{ n }} 个账号</span>
const a = ok ? '启用' : '停用' // 注释
const b = \`编辑任务 #\${id} 已保存\``
  const texts = findSegments(code).map((s) => s.text)
  assert.deepEqual(texts, ['刷新页面', '保存', '共', '个账号', '启用', '停用', '编辑任务 #', '已保存'])
})

test('findSegments: escape-последовательности не попадают в текст', () => {
  const code = String.raw`x('第一行\n第二行\t(备注)', 'C:\\路径')`
  assert.deepEqual(findSegments(code).map((s) => s.text), ['第一行', '第二行', '(备注)', '路径'])
})

test('findSegments: позиции указывают точно на текст', () => {
  const code = `x('  已保存  ')`
  const [s] = findSegments(code)
  assert.equal(code.slice(s.start, s.end), '已保存')
})

test('extractCsStrings: обычные, интерполированные, логи пропускаются', () => {
  const code = `
var a = "导入失败";
var b = $"已导入 {count} 个账号（{ok:F1}）";
_logger.LogWarning("不应出现 {Id}", id);
var c = @"路径""错误""";
var d = $"{{字面}}失败：{ex.Message}";
// "注释不算"
`
  const got = extractCsStrings(code).map((s) => [s.text, s.pattern])
  assert.deepEqual(got, [
    ['导入失败', false],
    ['已导入 {0} 个账号（{1}）', true],
    ['路径"错误"', false],
    ['{字面}失败：{0}', true],
  ])
})

test('translate: точное совпадение, шаблоны, вложенный перевод и разбор по пунктуации', () => {
  const { translate, missing } = createTranslator(
    { '导入失败': 'Ошибка импорта', '失败：': 'Ошибка:', '账号已冻结': 'Аккаунт заморожен', '保存': 'Сохранить' },
    { '已导入 {0} 个账号': 'Импортировано аккаунтов: {0}', '检查更新失败：{0}': 'Не удалось проверить обновления: {0}' },
  )
  assert.equal(translate('  导入失败 '), '  Ошибка импорта ')
  assert.equal(translate('已导入 12 个账号'), 'Импортировано аккаунтов: 12')
  assert.equal(translate('检查更新失败：账号已冻结'), 'Не удалось проверить обновления: Аккаунт заморожен')
  assert.equal(translate('失败：timeout'), 'Ошибка: timeout')
  assert.equal(translate('保存（导入失败）'), 'Сохранить (Ошибка импорта)')
  assert.equal(translate('Plain English'), 'Plain English')
  assert.equal(translate('完全未知'), '完全未知')
  assert.ok(missing.has('完全未知'))
})
