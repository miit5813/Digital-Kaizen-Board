import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'
import { check, clean, object, route, text } from '../services/http.js'
import { fieldOrder, fieldsForWrite } from '../services/templates.js'

const field = object({
  key: text(48), label: text(120),
  type: { type: 'string', enum: ['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT'] },
  required: { type: 'boolean' },
  options: { type: 'array', maxItems: 50, items: text(100) },
}, ['key', 'label', 'type'])

const props = {
  name: text(100, 2), description: text(600, 0), categoryId: { ...text(), nullable: true },
  fields: { type: 'array', maxItems: 30, items: field },
  isActive: { type: 'boolean' }, revision: { type: 'integer', minimum: 1 },
}

export default async function templatesRoutes(app) {
  const manage = PERMISSIONS.DICTIONARIES_MANAGE
  app.get('/templates', route(app, 'templates', null, {
    querystring: object({ all: { type: 'boolean' } }),
  }), async request => {
    const all = request.query.all && request.access.permissions.includes(manage)
    return prisma.suggestionTemplate.findMany({
      where: all ? {} : { isActive: true }, include: fieldOrder, orderBy: { name: 'asc' },
    })
  })

  async function save(request, reply) {
    const { id } = request.params
    const { name, description, categoryId, fields, isActive, revision } = request.body
    if (categoryId) {
      const category = await prisma.category.findUnique({ where: { id: categoryId } })
      check(category?.isActive, 'Неизвестная категория')
    }
    const data = {
      name: clean(name, 'Название', 2), description: description?.trim() ?? '',
      categoryId: categoryId || null, isActive,
      fields: { ...(id ? { deleteMany: {} } : {}), create: fieldsForWrite(fields) },
    }
    if (id) {
      return prisma.suggestionTemplate.update({
        where: { id, revision }, data: { ...data, revision: { increment: 1 } }, include: fieldOrder,
      })
    }
    const result = await prisma.suggestionTemplate.create({ data, include: fieldOrder })
    return reply.code(201).send(result)
  }
  app.post('/templates', route(app, 'templates', manage, {
    body: object(props, ['name', 'fields']),
  }), save)
  app.put('/templates/:id', route(app, 'templates', manage, {
    body: object(props, ['name', 'fields', 'revision']),
  }), save)
}
