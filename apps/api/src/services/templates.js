import { check, clean } from './http.js'

export const fieldOrder = { fields: { orderBy: { position: 'asc' } } }

export function fieldsForWrite(fields) {
  const keys = new Set()
  return fields.map(({ key, label, type, required = false, options = [] }, position) => {
    check(/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(key) && !(key in Object.prototype) && !keys.has(key),
      'Ключи полей должны быть уникальны, начинаться с латинской буквы и содержать только буквы, цифры и _')
    keys.add(key)
    const choices = options.map(option => clean(option, 'Вариант ответа'))
    if (type === 'SELECT') {
      check(choices.length >= 2 && choices.length === new Set(choices).size,
        'Для списка укажите минимум два разных варианта')
    } else check(!choices.length, 'Варианты ответа доступны только для списка')
    return { position, key, label: clean(label, 'Подпись'), type, required, options: choices }
  })
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateValues(fields, values = {}) {
  check(values && typeof values === 'object' && !Array.isArray(values), 'Поля должны быть объектом')
  const known = new Set(fields.map(f => f.key))
  check(Object.keys(values).every(key => known.has(key)), 'Передано поле, которого нет в шаблоне')
  const result = {}
  for (const field of fields) {
    let v = values[field.key]
    if (typeof v === 'string') v = v.trim()
    if (v === undefined || v === null || v === '') {
      check(!field.required, 'Заполните поле «' + field.label + '»')
      continue
    }
    const valid = {
      TEXT: () => typeof v === 'string' && v.length <= 2000,
      NUMBER: () => Number.isFinite(v),
      DATE: () => validDate(v),
      SELECT: () => field.options.includes(v),
      BOOLEAN: () => typeof v === 'boolean',
    }
    check(valid[field.type]?.(), 'Некорректное значение поля «' + field.label + '»')
    result[field.key] = v
  }
  return result
}

export async function cardData(db, body, previous) {
  const { categoryId, departmentId, templateId } = body
  const [category, department] = await Promise.all([
    db.category.findUnique({ where: { id: categoryId } }),
    db.department.findUnique({ where: { id: departmentId } }),
  ])
  check(category?.isActive && department, 'Неизвестная категория или отдел')
  let template = previous?.templateSnapshot
  if (previous) {
    check(templateId === undefined || templateId === previous.templateId, 'Нельзя заменить шаблон карточки')
  } else if (templateId) {
    template = await db.suggestionTemplate.findUnique({ where: { id: templateId }, include: fieldOrder })
    check(template?.isActive, 'Шаблон недоступен')
    check(body.templateRevision === undefined || template.revision === body.templateRevision,
      'Шаблон изменился. Обновите страницу и проверьте поля', 409)
  }
  check(!template?.categoryId || template.categoryId === categoryId, 'Категория не соответствует шаблону')
  return {
    title: clean(body.title, 'Название', 3),
    problem: clean(body.problem, 'Проблема', 3),
    solution: clean(body.solution, 'Решение', 3),
    effectValue: clean(body.effectValue, 'Эффект'),
    effectNote: body.effectNote?.trim() || null,
    categoryId, departmentId,
    ...(!previous && template ? { templateId, templateSnapshot: template } : {}),
    customValues: validateValues(template?.fields ?? [], body.customValues ?? previous?.customValues),
  }
}
