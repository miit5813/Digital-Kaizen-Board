import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, unzipSync, strToU8 } from 'fflate'
import { templates } from '../../../shared/templates.js'
import { fieldsForWrite, validateValues } from '../src/services/templates.js'
import { canAct, decision } from '../src/services/workflow.js'
import { TRANSITIONS, STATUSES, whereFor } from '../src/services/suggestions.js'
import { inspectFile, maxBytes } from '../src/services/files.js'
import { csv, xlsx } from '../src/services/export.js'

const author = { id: 'alice', permissions: ['suggestion.create'], roleIds: [] }
const manager = { id: 'eve', permissions: ['suggestion.manage', 'suggestion.view_all'], roleIds: ['expert'] }
const s = {
  status: 'IN_REVIEW', authorId: 'alice', revision: 3, stepIndex: 0, workflowId: 'v1',
  workflow: { steps: [
    { roleId: 'expert', users: [] },
    { users: [{ id: 'bob' }, { id: 'tom' }] },
  ] },
}

test('Список разрешённых переходов, включая конечные состояния', () => {
  const edges = STATUSES.flatMap(from => TRANSITIONS[from].map(to => from + '>' + to))
  assert.deepEqual(edges.sort(), [
    'DRAFT>IN_REVIEW', 'REWORK>IN_REVIEW', 'IN_REVIEW>REWORK', 'IN_REVIEW>REJECTED',
    'IN_REVIEW>IN_PROGRESS', 'APPROVED>IN_PROGRESS', 'IN_PROGRESS>IMPLEMENTED', 'IMPLEMENTED>CLOSED',
  ].sort())
})
test('Автор может отправлять только собственные черновики и доработки', () => {
  for (const status of STATUSES) {
    assert.equal(canAct({ ...s, status }, author), ['DRAFT', 'REWORK'].includes(status))
    assert.equal(canAct({ ...s, status, authorId: 'other' }, author), false)
  }
})
test('Сначала роль, затем любой один из двух сотрудников', () => {
  assert.equal(canAct(s, manager), true)
  assert.equal(canAct(s, { ...manager, roleIds: [] }), false)
  const data = decision(s, 'IN_PROGRESS', 3)
  assert.equal(data.stepIndex, 1)
  assert.equal(data.status, 'IN_REVIEW')
  const second = { ...s, stepIndex: 1, revision: 4 }
  assert.equal(canAct(second, manager), false)
  for (const id of ['bob', 'tom']) assert.equal(canAct(second, { ...manager, id }), true)
  assert.equal(decision(second, 'IN_PROGRESS', 4).status, 'IN_PROGRESS')
})
test('Старое решение и запрос без версии не могут пропустить шаг', () => {
  for (const v of [undefined, 2]) assert.throws(() => decision(s, 'IN_PROGRESS', v), { statusCode: 409 })
  assert.equal(decision(s, 'REWORK', 3).status, 'REWORK')
  assert.equal(decision(s, 'REJECTED', 3).status, 'REJECTED')
})
test('После доработки согласование снова начинается с первого шага прежней версии', () => {
  const data = decision({ ...s, status: 'REWORK', stepIndex: 1 }, 'IN_REVIEW', 3, { id: 'v2' })
  assert.equal(data.stepIndex, 0)
  assert.equal(Object.hasOwn(data, 'workflowId'), false)
})
test('Карточки без маршрута совместимы с прежним API', () => {
  const old = { ...s, workflow: null, workflowId: null }
  assert.equal(decision(old, 'IN_PROGRESS').status, 'IN_PROGRESS')
  assert.equal(decision({ ...old, status: 'REWORK' }, 'IN_REVIEW', 3, { id: 'later' }).workflowId, undefined)
  assert.equal(decision({ ...old, status: 'DRAFT' }, 'IN_REVIEW', 3, { id: 'v1' }).workflowId, 'v1')
})
test('Ограничение по автору сохраняется при фильтрации', () => {
  assert.equal(whereFor(author, { mine: false, q: 'пример' }).authorId, 'alice')
  assert.equal(whereFor(manager, { mine: true }).authorId, 'eve')
  assert.equal(whereFor(manager).authorId, undefined)
  assert.throws(() => whereFor(manager, { from: '2026-03-01', to: '2026-02-01' }))
})
test('У всех начальных шаблонов корректные определения полей', () => {
  assert.equal(templates.length, 4)
  for (const { fields } of templates) {
    assert.equal(fieldsForWrite(fields).length, fields.length)
    assert.throws(() => validateValues(fields, {}))
  }
})
test('Значения 0 и false считаются заполненными', () => {
  const fields = [{ key: 'a', required: true, type: 'BOOLEAN' }, { key: 'b', required: true, type: 'NUMBER' }]
  assert.deepEqual(validateValues(fields, { a: false, b: 0 }), { a: false, b: 0 })
  for (const bad of [{ a: 'false', b: 0 }, { a: false, b: '9' }, { a: true, b: Infinity }]) {
    assert.throws(() => validateValues(fields, bad))
  }
})
test('Проверяются дата, выбор из списка, пробелы и неизвестные ключи', () => {
  const fields = templates.find(t => t.id === 'organization').fields
  const values = { area: ' Склад ', stage: 'Порядок', date: '2024-02-29' }
  assert.equal(validateValues(fields, values).area, 'Склад')
  for (const patch of [{ area: ' ' }, { stage: 'нет' }, { date: '2026-02-29' }, { extra: 'нет' }]) {
    assert.throws(() => validateValues(fields, { ...values, ...patch }))
  }
  assert.throws(() => validateValues([], { amount: 25 }))
})
test('Конструктор отвергает повторы и зарезервированные ключи', () => {
  const field = { key: 'risk', label: 'Риск', type: 'SELECT', options: ['Да', 'Нет'] }
  assert.throws(() => fieldsForWrite([field, field]))
  assert.throws(() => fieldsForWrite([{ ...field, options: ['Да', ' Да '] }]))
  assert.throws(() => fieldsForWrite([{ ...field, key: 'constructor' }]))
})
test('Вложения проверяются по названию, размеру и сигнатуре', () => {
  const pdf = Buffer.from('%PDF-1.6')
  assert.equal(inspectFile('документ.PDF', pdf), 'application/pdf')
  assert.throws(() => inspectFile('../doc.pdf', pdf))
  assert.throws(() => inspectFile('image.jpg', pdf))
  assert.throws(() => inspectFile('x.pdf', Buffer.alloc(maxBytes + 1)), { statusCode: 413 })
  const doc = Buffer.from(zipSync({ '[Content_Types].xml': strToU8(''), 'word/document.xml': strToU8('') }))
  assert.match(inspectFile('x.docx', doc), /wordprocessingml/)
  assert.throws(() => inspectFile('x.xlsx', doc))
})
test('В CSV нейтрализуются формулы, XLSX хранит текст без формул', () => {
  assert.match(csv([['=2+2']]), /'=2\+2/)
  const file = xlsx([['=2+2', '<идея>']])
  assert.match(inspectFile('data.xlsx', file), /spreadsheetml/)
  const xml = Buffer.from(unzipSync(file)['xl/worksheets/sheet1.xml']).toString()
  assert.match(xml, /&lt;идея&gt;/)
  assert.doesNotMatch(xml, /<f>/)
})
