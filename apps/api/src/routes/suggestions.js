import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'
import { getUserAccess } from '../services/access.js'
import { STATUSES, TRANSITIONS, include, toDto } from '../services/suggestions.js'

const refSchema = {
  type: 'object',
  nullable: true,
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    color: { type: 'string' },
  },
}

const suggestionSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    code: { type: 'string' },
    number: { type: 'integer' },
    title: { type: 'string' },
    problem: { type: 'string' },
    solution: { type: 'string' },
    effectValue: { type: 'string', nullable: true },
    effectNote: { type: 'string', nullable: true },
    status: { type: 'string' },
    column: { type: 'string' },
    category: refSchema,
    department: refSchema,
    author: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        fullName: { type: 'string' },
        position: { type: 'string', nullable: true },
      },
    },
    createdAt: { type: 'string' },
    history: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fromStatus: { type: 'string', nullable: true },
          toStatus: { type: 'string' },
          comment: { type: 'string', nullable: true },
          actorName: { type: 'string' },
          createdAt: { type: 'string' },
        },
      },
    },
  },
}

function parseRange(from, to) {
  const range = {}
  if (from) range.gte = new Date(from)
  if (to) range.lte = new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to)
  const bad = Object.values(range).some((d) => Number.isNaN(d.getTime()))
  return { range, bad }
}

export default async function suggestionsRoutes(app) {
  const auth = [app.authenticate]
  const security = [{ bearerAuth: [] }]

  // Создание
  app.post(
    '/suggestions',
    {
      onRequest: [app.authenticate, app.requirePermission(PERMISSIONS.SUGGESTION_CREATE)],
      schema: {
        tags: ['suggestions'],
        security,
        body: {
          type: 'object',
          required: ['title', 'problem', 'solution', 'effectValue', 'categoryId', 'departmentId'],
          properties: {
            title: { type: 'string', minLength: 3 },
            problem: { type: 'string', minLength: 3 },
            solution: { type: 'string', minLength: 3 },
            effectValue: { type: 'string', minLength: 1 },
            effectNote: { type: 'string' },
            categoryId: { type: 'string' },
            departmentId: { type: 'string' },
          },
        },
        response: { 201: suggestionSchema },
      },
    },
    async (request, reply) => {
      const { title, problem, solution, effectValue, effectNote, categoryId, departmentId } =
        request.body

      const [category, department] = await Promise.all([
        prisma.category.findUnique({ where: { id: categoryId } }),
        prisma.department.findUnique({ where: { id: departmentId } }),
      ])
      if (!category || !department) {
        return reply.code(400).send({ message: 'Неизвестная категория или отдел' })
      }

      const created = await prisma.suggestion.create({
        data: {
          title,
          problem,
          solution,
          effectValue,
          effectNote,
          categoryId,
          departmentId,
          authorId: request.user.sub,
          history: { create: { toStatus: 'DRAFT', actorId: request.user.sub } },
        },
        include,
      })
      return reply.code(201).send(toDto(created))
    }
  )

  // Список: свои, а при праве view_all все
  app.get(
    '/suggestions',
    {
      onRequest: auth,
      schema: {
        tags: ['suggestions'],
        security,
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: STATUSES },
            categoryId: { type: 'string' },
            departmentId: { type: 'string' },
            q: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 200, default: 100 },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              items: { type: 'array', items: suggestionSchema },
              total: { type: 'integer' },
              page: { type: 'integer' },
              limit: { type: 'integer' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { status, categoryId, departmentId, q, from, to, page, limit } = request.query
      const access = await getUserAccess(request.user.sub)

      const where = {}
      if (!access.permissions.includes(PERMISSIONS.SUGGESTION_VIEW_ALL)) {
        where.authorId = request.user.sub
      }
      if (status) where.status = status
      if (categoryId) where.categoryId = categoryId
      if (departmentId) where.departmentId = departmentId
      if (from || to) {
        const { range, bad } = parseRange(from, to)
        if (bad) return reply.code(400).send({ message: 'Некорректная дата в from или to' })
        where.createdAt = range
      }
      if (q) {
        where.OR = [
          { title: { contains: q, mode: 'insensitive' } },
          { problem: { contains: q, mode: 'insensitive' } },
          { solution: { contains: q, mode: 'insensitive' } },
          { author: { fullName: { contains: q, mode: 'insensitive' } } },
        ]
      }

      const [rows, total] = await Promise.all([
        prisma.suggestion.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include,
        }),
        prisma.suggestion.count({ where }),
      ])
      return { items: rows.map(toDto), total, page, limit }
    }
  )

  // Одна карточка с журналом статусов
  app.get(
    '/suggestions/:id',
    {
      onRequest: auth,
      schema: {
        tags: ['suggestions'],
        security,
        params: { type: 'object', properties: { id: { type: 'string' } } },
        response: { 200: suggestionSchema },
      },
    },
    async (request, reply) => {
      const s = await prisma.suggestion.findUnique({
        where: { id: request.params.id },
        include: {
          ...include,
          history: {
            orderBy: { createdAt: 'asc' },
            include: { actor: { select: { fullName: true } } },
          },
        },
      })
      if (!s) return reply.code(404).send({ message: 'Карточка не найдена' })

      const access = await getUserAccess(request.user.sub)
      const canView =
        s.authorId === request.user.sub ||
        access.permissions.includes(PERMISSIONS.SUGGESTION_VIEW_ALL)
      if (!canView) return reply.code(403).send({ message: 'Недостаточно прав' })

      return toDto(s)
    }
  )

  // Смена статуса
  app.patch(
    '/suggestions/:id/status',
    {
      onRequest: auth,
      schema: {
        tags: ['suggestions'],
        security,
        params: { type: 'object', properties: { id: { type: 'string' } } },
        body: {
          type: 'object',
          required: ['to'],
          properties: {
            to: { type: 'string', enum: STATUSES },
            comment: { type: 'string' },
          },
        },
        response: { 200: suggestionSchema },
      },
    },
    async (request, reply) => {
      const { id } = request.params
      const { to, comment } = request.body

      const s = await prisma.suggestion.findUnique({ where: { id }, include })
      if (!s) return reply.code(404).send({ message: 'Карточка не найдена' })

      if (!(TRANSITIONS[s.status] ?? []).includes(to)) {
        return reply
          .code(409)
          .send({ message: `Переход из статуса ${s.status} в ${to} недопустим` })
      }

      // Автор может отправить своё предложение на рассмотрение, остальное делает управляющий
      const access = await getUserAccess(request.user.sub)
      const canManage = access.permissions.includes(PERMISSIONS.SUGGESTION_MANAGE)
      const authorSubmits = s.authorId === request.user.sub && to === 'IN_REVIEW'
      if (!canManage && !authorSubmits) {
        return reply.code(403).send({ message: 'Недостаточно прав' })
      }

      const [updated] = await prisma.$transaction([
        prisma.suggestion.update({ where: { id }, data: { status: to }, include }),
        prisma.statusHistory.create({
          data: {
            suggestionId: id,
            fromStatus: s.status,
            toStatus: to,
            actorId: request.user.sub,
            comment,
          },
        }),
      ])
      return toDto(updated)
    }
  )
}
