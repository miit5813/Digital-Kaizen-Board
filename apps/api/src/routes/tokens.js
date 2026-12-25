import { randomBytes } from 'node:crypto'
import { prisma } from '../db.js'
import { digest } from '../plugins/auth.js'
import { check, clean, object, route, text } from '../services/http.js'

export default async function tokenRoutes(app) {
  const select = { id: true, name: true, createdAt: true, expiresAt: true }
  app.addHook('preHandler', async request => {
    check(!request.viaToken, 'Для управления ключами войдите по паролю', 403)
  })

  app.get('/me/tokens', route(app, 'tokens'), async request =>
    prisma.apiToken.findMany({ where: { userId: request.user.sub }, select }))

  app.post('/me/tokens', route(app, 'tokens', null, {
    body: object({ name: text(80), days: { type: 'integer', minimum: 1, maximum: 365 } }, ['name']),
  }), async (request, reply) => {
    const token = 'kz_' + randomBytes(32).toString('hex')
    const data = await prisma.apiToken.create({
      data: {
        userId: request.user.sub, name: clean(request.body.name, 'Имя ключа'),
        digest: digest(token), expiresAt: new Date(Date.now() + (request.body.days ?? 30) * 86400000),
      }, select,
    })
    return reply.code(201).send({ ...data, token })
  })

  app.delete('/me/tokens/:id', route(app, 'tokens'), async (request, reply) => {
    const { count } = await prisma.apiToken.deleteMany({
      where: { id: request.params.id, userId: request.user.sub },
    })
    check(count, 'Ключ не найден', 404)
    return reply.code(204).send()
  })
}
