import { zipSync, strToU8 } from 'fflate'

const labels = {
  DRAFT: 'Черновик', REWORK: 'На доработке', IN_REVIEW: 'На рассмотрении',
  REJECTED: 'Отклонено', APPROVED: 'Одобрено', IN_PROGRESS: 'В работе',
  IMPLEMENTED: 'Внедрено', CLOSED: 'Закрыто',
}

export function table(items) {
  const columns = ['№', 'Название', 'Статус', 'Отдел', 'Категория', 'Автор', 'Создано (UTC)',
    'Проблема', 'Решение', 'Эффект', 'Пояснение', 'Шаблон', 'Дополнительные поля']
  return [columns, ...items.map(s => [
    s.number, s.title, labels[s.status], s.department?.name, s.category?.name, s.author.fullName,
    s.createdAt.toISOString(), s.problem, s.solution, s.effectValue, s.effectNote, s.templateSnapshot?.name,
    s.templateSnapshot?.fields.map(f => f.label + ': ' + (s.customValues[f.key] ?? '—')).join('\n'),
  ])]
}

export function csv(rows) {
  const cell = value => {
    let v = String(value ?? '')
    if (/^\s*[=+\-@]|^[\t\r\n]/.test(v)) v = "'" + v
    return '"' + v.replaceAll('"', '""') + '"'
  }
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n')
}

const xml = value => String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function xlsx(rows) {
  const root = 'http://schemas.openxmlformats.org'
  const main = root + '/spreadsheetml/2006/main'
  const rel = root + '/officeDocument/2006/relationships'
  const link = (type, target) => strToU8(
    '<Relationships xmlns="' + root + '/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="' + rel + '/' + type + '" Target="' + target + '"/></Relationships>')
  const data = rows.map(row => '<row>' + row.map(value =>
    '<c t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>').join('') + '</row>').join('')
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="' + root + '/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': link('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': strToU8('<workbook xmlns="' + main + '" xmlns:r="' + rel +
      '"><sheets><sheet name="Предложения" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': link('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet xmlns="' + main + '">' +
      '<cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="13" width="28" customWidth="1"/></cols>' +
      '<sheetData>' + data + '</sheetData><autoFilter ref="A1:M' + rows.length + '"/></worksheet>'),
  }, { level: 3 }))
}
