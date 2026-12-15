import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'
import { getUserAccess } from '../services/access.js'

const STATUSES = [
  'DRAFT', 'IN_REVIEW', 'REWORK', 'REJECTED',
  'APPROVED', 'IN_PROGRESS', 'IMPLEMENTED', 'CLOSED',
]

const suggestionSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    number: { type: 'integer' },
    title: { type: 'string' },
    problem: { type: 'string' },
    proposal: { type: 'string' },
    expectedEffect: { type: 'string', nullable: true },
    status: { type: 'string' },
    authorId: { type: 'string' },
    author: {
      type: 'object',
      properties: { id: { type: 'string' }, fullName: { type: 'string' } },
    },
    createdAt: { type: 'string', format: 'date-time' },
  },
}

const withAuthor = { author: { select: { id: true, fullName: true } } }

export default async function suggestionsRoutes(app) {
  const auth = { onRequest: [app.authenticate] }
  const security = [{ bearerAuth: [] }]

  // Создание
  app.post(
    '/suggestions',
    {
      onRequest: [
        app.authenticate,
        app.requirePermission(PERMISSIONS.SUGGESTION_CREATE),
      ],
      schema: {
        tags: ['suggestions'],
        security,
        body: {
          type: 'object',
          required: ['title', 'problem', 'proposal'],
          properties: {
            title: { type: 'string', minLength: 3 },
            problem: { type: 'string', minLength: 3 },
            proposal: { type: 'string', minLength: 3 },
            expectedEffect: { type: 'string' },
          },
        },
        response: { 201: suggestionSchema },
      },
    },
    async (request, reply) => {
      const suggestion = await prisma.suggestion.create({
        data: { ...request.body, authorId: request.user.sub },
        include: withAuthor,
      })
      return reply.code(201).send(suggestion)
    }
  )

  // Список: свои, а при праве view_all все
  app.get(
    '/suggestions',
    {
      ...auth,
      schema: {
        tags: ['suggestions'],
        security,
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: STATUSES },
            q: { type: 'string' },
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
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
    async (request) => {
      const { status, q, page, limit } = request.query
      const access = await getUserAccess(request.user.sub)

      const where = {}
      if (!access.permissions.includes(PERMISSIONS.SUGGESTION_VIEW_ALL)) {
        where.authorId = request.user.sub
      }
      if (status) where.status = status
      if (q) {
        where.OR = [
          { title: { contains: q, mode: 'insensitive' } },
          { problem: { contains: q, mode: 'insensitive' } },
          { proposal: { contains: q, mode: 'insensitive' } },
        ]
      }

      const [items, total] = await Promise.all([
        prisma.suggestion.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include: withAuthor,
        }),
        prisma.suggestion.count({ where }),
      ])
      return { items, total, page, limit }
    }
  )

  // Одна карточка
  app.get(
    '/suggestions/:id',
    {
      ...auth,
      schema: {
        tags: ['suggestions'],
        security,
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
        response: { 200: suggestionSchema },
      },
    },
    async (request, reply) => {
      const suggestion = await prisma.suggestion.findUnique({
        where: { id: request.params.id },
        include: withAuthor,
      })
      if (!suggestion) {
        return reply.code(404).send({ message: 'Карточка не найдена' })
      }
      const access = await getUserAccess(request.user.sub)
      const canView =
        suggestion.authorId === request.user.sub ||
        access.permissions.includes(PERMISSIONS.SUGGESTION_VIEW_ALL)
      if (!canView) {
        return reply.code(403).send({ message: 'Недостаточно прав' })
      }
      return suggestion
    }
  )
}