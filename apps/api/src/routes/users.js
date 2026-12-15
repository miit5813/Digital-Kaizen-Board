import bcrypt from 'bcryptjs'
import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'

const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    login: { type: 'string' },
    fullName: { type: 'string' },
    email: { type: 'string', nullable: true },
    position: { type: 'string', nullable: true },
    isActive: { type: 'boolean' },
  },
}

export default async function usersRoutes(app) {
  const guard = [app.authenticate, app.requirePermission(PERMISSIONS.USERS_MANAGE)]

  app.get(
    '/users',
    {
      onRequest: guard,
      schema: {
        tags: ['users'],
        security: [{ bearerAuth: [] }],
        response: { 200: { type: 'array', items: userSchema } },
      },
    },
    async () => prisma.user.findMany({ orderBy: { fullName: 'asc' } })
  )

  app.post(
    '/users',
    {
      onRequest: guard,
      schema: {
        tags: ['users'],
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['login', 'password', 'fullName'],
          properties: {
            login: { type: 'string', minLength: 3 },
            password: { type: 'string', minLength: 6 },
            fullName: { type: 'string', minLength: 2 },
            email: { type: 'string' },
            position: { type: 'string' },
            roleIds: { type: 'array', items: { type: 'string' } },
          },
        },
        response: { 201: userSchema },
      },
    },
    async (request, reply) => {
      const { login, password, fullName, email, position, roleIds = [] } = request.body

      const exists = await prisma.user.findUnique({ where: { login } })
      if (exists) {
        return reply.code(409).send({ message: 'Такой логин уже занят' })
      }

      const user = await prisma.user.create({
        data: {
          login,
          fullName,
          email,
          position,
          passwordHash: await bcrypt.hash(password, 10),
          roles: { create: roleIds.map((roleId) => ({ roleId })) },
        },
      })
      return reply.code(201).send(user)
    }
  )
}