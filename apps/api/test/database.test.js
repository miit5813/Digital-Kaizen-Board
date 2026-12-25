import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ensureDatabase } from '../scripts/database.js'

const url = 'postgresql://kaizen@localhost:5433/kaizen'
const noWait = async () => {}

function fakeDocker({ state = 'running', names = 'kaizen-db', port = '5433', retries = 0 } = {}) {
  const calls = []
  function run(...args) {
    calls.push(args.join(' '))
    if (args[1] === 'ls') return names
    if (args[1] === 'inspect') {
      return args[3].includes('PortBindings')
        ? JSON.stringify({ '5432/tcp': [{ HostIp: '0.0.0.0', HostPort: port }] })
        : state
    }
    if (args[0] === 'exec' && retries-- > 0) throw new Error('starting')
    return ''
  }
  return { calls, run }
}

test('Существующий контейнер работает без повторного вызова Compose', async () => {
  const { calls, run } = fakeDocker()
  await ensureDatabase(url, run, noWait)
  assert.ok(calls.at(-1).startsWith('exec kaizen-db pg_isready'))
  assert.ok(!calls.some(c => /compose|start|remove|stop/.test(c)))
})

test('Остановленный контейнер запускается один раз, PostgreSQL может быть готов позже', async () => {
  const { calls, run } = fakeDocker({ state: 'exited', retries: 2 })
  await ensureDatabase(url, run, noWait)
  assert.equal(calls.filter(c => c === 'container start kaizen-db').length, 1)
  assert.equal(calls.filter(c => c.startsWith('exec ')).length, 3)
  assert.ok(!calls.some(c => c.startsWith('compose')))
})

test('Compose запускается только при отсутствии точного имени', async () => {
  const { calls, run } = fakeDocker({ names: 'kaizen-db-copy' })
  await ensureDatabase(url, run, noWait)
  assert.equal(calls.filter(c => c === 'compose up -d --wait db').length, 1)
})

test('Неверный порт блокирует запуск до миграций', async () => {
  const { calls, run } = fakeDocker({ port: '5432', state: 'exited' })
  await assert.rejects(ensureDatabase(url, run), /порт 5433/)
  assert.ok(!calls.some(c => /compose|start|exec/.test(c)))
})

test('При недоступности Docker нет попытки создать второй контейнер', async () => {
  const calls = []
  await assert.rejects(ensureDatabase(url, (...args) => {
    calls.push(args[0])
    throw new Error('Docker недоступен')
  }), /Docker недоступен/)
  assert.deepEqual(calls, ['container'])
})
