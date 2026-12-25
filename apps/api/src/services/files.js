import { extname, resolve } from 'node:path'
import { homedir } from 'node:os'
import { unzipSync } from 'fflate'
import { check } from './http.js'

export const maxBytes = 10 * 1024 * 1024
export const folder = () => resolve(process.env.UPLOAD_DIR || resolve(homedir(), '.kaizen-board', 'uploads'))
export const types = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

function office(data, root) {
  const entries = new Set()
  try {
    // Читаем только каталог ZIP, не распаковываем содержимое на диск или в память.
    unzipSync(data, { filter(entry) {
      entries.add(entry.name)
      return false
    } })
    return entries.has('[Content_Types].xml') && entries.has(root) &&
      ![...entries].some(name => /vbaProject\.bin$/i.test(name))
  } catch { return false }
}

export function inspectFile(filename, data) {
  check(filename.length <= 180 && !/[\\/:*?"<>|\x00-\x1f\x7f]/.test(filename), 'Некорректное имя файла')
  check(Buffer.isBuffer(data) && data.length, 'Файл пуст')
  check(data.length <= maxBytes, 'Размер файла больше 10 МБ', 413)
  const ext = extname(filename).slice(1).toLowerCase()
  const prefix = hex => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'))
  const valid = {
    jpg: () => prefix('ffd8ff'), jpeg: () => prefix('ffd8ff'),
    png: () => prefix('89504e470d0a1a0a'), pdf: () => prefix('255044462d'),
    docx: () => prefix('504b0304') && office(data, 'word/document.xml'),
    xlsx: () => prefix('504b0304') && office(data, 'xl/workbook.xml'),
  }
  check(Object.hasOwn(valid, ext) && valid[ext](), 'Нужен корректный JPG, PNG, PDF, DOCX или XLSX')
  return types[ext]
}
