import { prisma } from '../db.js'
import { PERMISSIONS, ALL_PERMISSIONS } from '../permissions.js'

const roleSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string', nullable: true },
    permissions: { type: 'array', items: { type: 'string' } },
    isSystem: { type: 'boolean' },
  },
}

export default async function rolesRoutes(app) {
  const guard = [app.authenticate, app.requirePermission(PERMISSIONS.ROLES_MANAGE)]

  app.get(
    '/roles',
    {
      onRequest: guard,
      schema: {
        tags: ['roles'],
        security: [{ bearerAuth: [] }],
        response: { 200: { type: 'array', items: roleSchema } },
      },
    },
    async () => prisma.role.findMany({ orderBy: { name: 'asc' } })
  )

  app.get(
    '/permissions',
    {
      onRequest: guard,
      schema: {
        tags: ['roles'],
        security: [{ bearerAuth: [] }],
        response: { 200: { type: 'array', items: { type: 'string' } } },
      },
    },
    async () => ALL_PERMISSIONS
  )

  app.post(
    '/roles',
    {
      onRequest: guard,
      schema: {
        tags: ['roles'],
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['name', 'permissions'],
          properties: {
            name: { type: 'string', minLength: 2 },
            description: { type: 'string' },
            permissions: {
              type: 'array',
              items: { type: 'string', enum: ALL_PERMISSIONS },
            },
          },
        },
        response: { 201: roleSchema },
      },
    },
    async (request, reply) => {
      const { name, description, permissions } = request.body
      const exists = await prisma.role.findUnique({ where: { name } })
      if (exists) {
        return reply.code(409).send({ message: 'Роль с таким названием уже есть' })
      }
      const role = await prisma.role.create({
        data: { name, description, permissions },
      })
      return reply.code(201).send(role)
    }
  )
}