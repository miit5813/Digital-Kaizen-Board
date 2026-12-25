import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { BuildApp } from '../src/app.js'

test('Fastify открывает интерфейс и OpenAPI, защищает данные и исходники', async () => {
  process.env.JWT_SECRET = randomUUID()
  const app = await BuildApp({ logger: false })
  try {
    const docs = (await app.inject('/docs/json')).json()
    for (const path of ['/templates', '/workflows', '/suggestions', '/dashboard', '/notifications', '/me/tokens']) {
      assert.ok(docs.paths[path].get)
      assert.equal((await app.inject(path)).statusCode, 401)
    }
    for (const path of ['/index.html', '/login.html', '/frontend/forms.js', '/frontend/panels.js', '/shared/templates.js']) {
      assert.equal((await app.inject(path)).statusCode, 200)
    }
    for (const path of ['/apps/api/.env', '/.git/config', '/src/db.js']) {
      assert.equal((await app.inject(path)).statusCode, 404)
    }
  } finally { await app.close() }
})
