import fp from 'fastify-plugin'
import { createHash } from 'node:crypto'
import { prisma } from '../db.js'
import { getUserAccess } from '../services/access.js'

export const digest = token => createHash('sha256').update(token).digest('hex')

export default fp(async function authPlugin(app) {
  app.decorateRequest('access', null)
  app.decorateRequest('viaToken', false)
  app.decorate('authenticate', async function (request, reply) {
    const fail = () => reply.code(401).send({ message: 'Требуется вход в систему' })
    const key = request.headers.authorization?.match(/^Bearer (kz_[a-f0-9]{64})$/i)?.[1]
    if (key) {
      const row = await prisma.apiToken.findUnique({ where: { digest: digest(key) } })
      if (!row || row.expiresAt <= new Date()) return fail()
      request.user = { sub: row.userId }
      request.viaToken = true
    } else {
      try { await request.jwtVerify() } catch { return fail() }
    }
    request.access = await getUserAccess(request.user.sub)
    if (!request.access) return fail()
  })

  app.decorate('requirePermission', code => async (request, reply) => {
    if (!request.access.permissions.includes(code)) {
      return reply.code(403).send({ message: 'Недостаточно прав' })
    }
  })
})
