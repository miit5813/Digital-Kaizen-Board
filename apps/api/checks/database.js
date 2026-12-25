import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scenario } from './scenario.js'

// Это отдельная схема PostgreSQL со случайным именем. Рабочие таблицы не затрагиваются.
const url = new URL(process.env.DATABASE_URL)
if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Для тестов нужен PostgreSQL')
const schema = 'kaizen_test_' + randomUUID().replaceAll('-', '')
url.searchParams.set('schema', schema)
const folder = await mkdtemp(join(tmpdir(), 'kaizen-test-'))
Object.assign(process.env, {
  DATABASE_URL: url.href,
  UPLOAD_DIR: folder,
  JWT_SECRET: randomUUID(),
  SEED_ADMIN_PASSWORD: randomUUID(),
  SEED_DEMO: 'true',
  SMTP_URL: '', WEBHOOK_URL: '',
})
const { prisma } = await import('../src/db.js')
const { BuildApp } = await import('../src/app.js')
const app = await BuildApp({ logger: false })
let created = false
try {
  // Имя схемы создаётся выше, ввод пользователя в SQL не передаётся.
  await prisma.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"')
  created = true
  const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' })
  run('node_modules/prisma/build/index.js', 'migrate', 'deploy')
  run('prisma/seed.js')
  console.log('Успешных HTTP-запросов с ожидаемым результатом', await scenario(app))
} finally {
  await app.close()
  try {
    if (created) await prisma.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE')
  } finally {
    await prisma.$disconnect()
    await rm(folder, { recursive: true, force: true })
  }
}
