import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const name = 'kaizen-db'
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
}).trim()

export async function ensureDatabase(databaseUrl, run = docker, pause = wait) {
  const url = new URL(databaseUrl)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Для внешнего PostgreSQL используйте npm run db:apply без запуска Docker.')
  }

  // Контейнер может принадлежать другой копии проекта. Compose тогда не узнает его.
  const names = run('container', 'ls', '-a', '--filter', 'name=' + name, '--format', '{{.Names}}')
  if (!names.split(/\r?\n/).includes(name)) {
    console.log('Создаём базу через Docker Compose')
    run('compose', 'up', '-d', '--wait', 'db')
  }

  const inspect = format => run('container', 'inspect', '--format', format, name)
  const ports = JSON.parse(inspect('{{json .HostConfig.PortBindings}}'))
  const port = url.port || '5432'
  if (!ports?.['5432/tcp']?.some(binding => binding.HostPort === port)) {
    throw new Error('У kaizen-db нет проброса на порт ' + port + '. Проверьте DATABASE_URL и docker port kaizen-db.')
  }
  const state = inspect('{{.State.Status}}')
  if (state === 'exited' || state === 'created') {
    console.log('Запускаем существующий kaizen-db')
    run('container', 'start', name)
  } else if (state !== 'running' && state !== 'restarting') {
    throw new Error('Состояние kaizen-db — ' + state + '. Проверьте контейнер в Docker Desktop.')
  }

  // У старого контейнера может не быть healthcheck.
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      run('exec', name, 'pg_isready', '-q', '-h', '127.0.0.1', '-p', '5432',
        '-U', decodeURIComponent(url.username), '-d', decodeURIComponent(url.pathname.slice(1)))
      console.log('PostgreSQL в kaizen-db готов. Порт на компьютере — ' + port)
      return
    } catch (error) {
      if (attempt === 29) throw error
      await pause(1000)
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await ensureDatabase(process.env.DATABASE_URL)
  } catch (error) {
    console.error(error.code === 'ERR_INVALID_URL' ? 'Проверьте DATABASE_URL в .env' : error.message)
    process.exitCode = 1
  }
}
