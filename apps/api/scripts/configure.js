import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

// Создаём конфигурацию для локальной разработки только при первом запуске.
const example = await readFile('.env.example', 'utf8')
const config = example.replace(/^JWT_SECRET=.*$/m, 'JWT_SECRET="' + randomBytes(48).toString('hex') + '"')
try {
  await writeFile('.env', config, { flag: 'wx', mode: 0o600 })
  console.log('Создан .env для локальной разработки')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('Используется существующий .env')
}
