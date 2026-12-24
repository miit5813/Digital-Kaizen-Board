import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { unzipSync } from 'fflate'

// Сценарий запускается только в отдельной тестовой схеме с SEED_DEMO=true.
export async function scenario(app) {
  let checks = 0
  async function send(token, method, url, payload, expected = 200) {
    const headers = token ? { authorization: 'Bearer ' + token } : {}
    if (Buffer.isBuffer(payload)) headers['content-type'] = 'application/octet-stream'
    const res = await app.inject({ method, url, payload, headers })
    assert.equal(res.statusCode, expected, method + ' ' + url + ' → ' + res.statusCode + ' ' + res.body.slice(0, 180))
    checks++
    if (expected === 204) return null
    if (res.headers['content-type']?.includes('application/json')) return res.json()
    return res.rawPayload
  }
  const login = async (login, password) => (await send(null, 'POST', '/auth/login', { login, password })).token
  const get = (token, url) => send(token, 'GET', url)
  const admin = await login('admin', process.env.SEED_ADMIN_PASSWORD || 'admin12345')
  const author = await login('author1', 'author123')
  const expert = await login('expert1', 'expert123')
  const adminId = (await get(admin, '/me')).id
  const roles = await get(admin, '/roles')
  const authorRole = roles.find(r => r.name === 'Автор')
  const expertRole = roles.find(r => r.name === 'Эксперт')
  const suffix = randomUUID()
  const otherLogin = 'qa-' + suffix
  await send(admin, 'POST', '/users', {
    login: otherLogin, password: suffix, fullName: 'Второй автор', roleIds: [authorRole.id],
  }, 201)
  const other = await login(otherLogin, suffix)
  await send(author, 'GET', '/dashboard', undefined, 403)
  await send(author, 'GET', '/reports/export', undefined, 403)
  await send(author, 'POST', '/templates', {}, 403)
  const departmentId = (await get(admin, '/departments'))[0].id
  const categoryId = (await get(admin, '/categories'))[0].id
  const templates = await get(author, '/templates')
  for (const id of ['safety', 'quality', 'savings', 'organization']) assert.ok(templates.some(t => t.id === id))
  const form = {
    name: 'Пробный шаблон ' + suffix, categoryId,
    fields: [{ key: 'amount', type: 'NUMBER', label: 'Расходы', required: true }],
  }
  const template = await send(admin, 'POST', '/templates', form, 201)
  const data = {
    title: 'Проверка ' + suffix, departmentId, categoryId, templateId: template.id, templateRevision: 1,
    problem: 'Перерасход бумаги', solution: 'Включить двустороннюю печать', effectValue: '100 ₽',
  }
  await send(author, 'POST', '/suggestions', data, 400)
  data.customValues = { amount: 0 }
  let card = await send(author, 'POST', '/suggestions', data, 201)
  const path = '/suggestions/' + card.id
  assert.equal(card.customValues.amount, 0)
  assert.deepEqual(card.actions, ['IN_REVIEW'])
  const hidden = await send(admin, 'PUT', '/templates/' + template.id, {
    ...form, revision: 1, fields: [], isActive: false,
  })
  assert.equal(hidden.fields.length, 0)
  await send(author, 'POST', '/suggestions', data, 400)
  assert.equal((await get(author, path)).template.fields[0].label, 'Расходы')
  await send(other, 'GET', path, undefined, 403)
  await send(other, 'POST', path + '/comments', { text: 'Чужая карточка' }, 403)
  await send(expert, 'POST', path + '/comments', { text: 'Проверено' }, 201)
  assert.equal((await get(author, path)).comments.at(-1).text, 'Проверено')
  const file = Buffer.from('%PDF-1.4\n%%EOF')
  const attachment = await send(author, 'POST', path + '/attachments?filename=info.pdf', file, 201)
  const download = path + '/attachments/' + attachment.id
  await send(other, 'GET', download, undefined, 403)
  assert.deepEqual(await get(expert, download), file)
  await send(expert, 'POST', path + '/attachments?filename=info.jpg', file, 400)
  const workflow = await send(admin, 'POST', '/workflows', {
    name: 'Контроль',
    steps: [{ name: 'Проверка', roleId: expertRole.id }, { name: 'Решение', userIds: [adminId] }],
  }, 201)
  const move = async (token, to, expected = 200, revision = card.revision) => {
    const result = await send(token, 'PATCH', path + '/status', { to, revision }, expected)
    if (expected === 200) card = result
  }
  await move(author, 'IN_PROGRESS', 409)
  await move(author, 'IN_REVIEW')
  assert.equal(card.review.version, workflow.version)
  await move(admin, 'IN_PROGRESS', 403)
  await move(author, 'IN_PROGRESS', 403)
  await move(expert, 'REWORK')
  card = await send(author, 'PUT', path, { ...data, revision: card.revision, customValues: { amount: 500 } })
  assert.equal(card.customValues.amount, 500)
  await send(admin, 'POST', '/workflows', { name: 'Базовый', steps: [] }, 201)
  await move(author, 'IN_REVIEW')
  assert.equal(card.review.version, workflow.version)
  const last = card.revision
  await move(expert, 'IN_PROGRESS')
  assert.equal(card.review.index, 2)
  assert.equal(card.status, 'IN_REVIEW')
  await move(admin, 'IN_PROGRESS', 409, last)
  await move(expert, 'IN_PROGRESS', 403)
  await move(admin, 'IN_PROGRESS')
  await move(expert, 'IMPLEMENTED')
  await move(expert, 'CLOSED')
  await move(admin, 'IN_REVIEW', 409)
  const full = await get(author, path)
  assert.equal(full.history.length, 8)
  assert.equal(full.status, 'CLOSED')
  assert.equal(full.attachments.length, 1)
  assert.equal((await get(other, '/suggestions?q=' + suffix)).total, 0)
  const inbox = await get(author, '/notifications')
  assert.ok(inbox.unread > 0)
  await send(author, 'PATCH', '/notifications/all/read')
  assert.equal((await get(author, '/notifications')).unread, 0)
  assert.equal((await get(admin, '/dashboard?q=' + suffix)).done, 1)
  const csv = await get(admin, '/reports/export?format=csv&q=' + suffix)
  assert.ok(csv.toString().includes('Расходы: 500'))
  const excel = await get(admin, '/reports/export?format=xlsx&q=' + suffix)
  assert.ok(unzipSync(excel)['xl/worksheets/sheet1.xml'])
  const key = await send(author, 'POST', '/me/tokens', { name: 'QA' }, 201)
  assert.equal((await get(key.token, path)).id, card.id)
  await send(key.token, 'GET', '/me/tokens', undefined, 403)
  await send(author, 'DELETE', '/me/tokens/' + key.id, undefined, 204)
  await send(key.token, 'GET', path, undefined, 401)
  return checks
}
