import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'

const departmentSchema = {
  type: 'object',
  properties: { id: { type: 'string' }, name: { type: 'string' } },
}

const categorySchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    color: { type: 'string' },
  },
}

export default async function dictionariesRoutes(app) {
  const security = [{ bearerAuth: [] }]
  const read = [app.authenticate]
  const manage = [app.authenticate, app.requirePermission(PERMISSIONS.DICTIONARIES_MANAGE)]

  app.get(
    '/departments',
    {
      onRequest: read,
      schema: {
        tags: ['dictionaries'],
        security,
        response: { 200: { type: 'array', items: departmentSchema } },
      },
    },
    async () => prisma.department.findMany({ orderBy: { name: 'asc' } })
  )

  app.post(
    '/departments',
    {
      onRequest: manage,
      schema: {
        tags: ['dictionaries'],
        security,
        body: {
          type: 'object',
          required: ['name'],
          properties: { name: { type: 'string', minLength: 2 } },
        },
        response: { 201: departmentSchema },
      },
    },
    async (request, reply) => {
      const { name } = request.body
      if (await prisma.department.findUnique({ where: { name } })) {
        return reply.code(409).send({ message: 'Такой отдел уже есть' })
      }
      return reply.code(201).send(await prisma.department.create({ data: { name } }))
    }
  )

  app.get(
    '/categories',
    {
      onRequest: read,
      schema: {
        tags: ['dictionaries'],
        security,
        response: { 200: { type: 'array', items: categorySchema } },
      },
    },
    async () =>
      prisma.category.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } })
  )

  app.post(
    '/categories',
    {
      onRequest: manage,
      schema: {
        tags: ['dictionaries'],
        security,
        body: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', minLength: 2 },
            color: { type: 'string', enum: ['green', 'orange', 'red', 'blue', 'purple'] },
          },
        },
        response: { 201: categorySchema },
      },
    },
    async (request, reply) => {
      const { name, color = 'blue' } = request.body
      if (await prisma.category.findUnique({ where: { name } })) {
        return reply.code(409).send({ message: 'Такая категория уже есть' })
      }
      return reply.code(201).send(await prisma.category.create({ data: { name, color } }))
    }
  )
}
