import { suggestionSchema } from '../services/schema.js'
import { prisma } from '../db.js'
import { PERMISSIONS as P } from '../permissions.js'
import { check, object, text, route } from '../services/http.js'
import { cardData } from '../services/templates.js'
import { canAct, currentStep, decision } from '../services/workflow.js'
import { notify, deliver } from '../services/notifications.js'
import {
  STATUSES, TRANSITIONS, include, toDto, filterProps, whereFor,
  cardBody, visibleCard, commentAuthor,
} from '../services/suggestions.js'

const options = (app, schema, permission) => route(app, 'suggestions', permission, schema)

export default async function suggestionsRoutes(app) {
  app.post('/suggestions', options(app, { body: cardBody, response: { 201: suggestionSchema } }, P.SUGGESTION_CREATE), async (req, reply) => {
    const created = await prisma.$transaction(async db => {
      const data = await cardData(db, req.body)
      return db.suggestion.create({
        data: {
          ...data, authorId: req.access.id,
          history: { create: { toStatus: 'DRAFT', actorId: req.access.id } },
        }, include,
      })
    })
    deliver(req.log, 'suggestion.created', created)
    return reply.code(201).send(toDto(created, req.access))
  })

  app.get('/suggestions', options(app, {
    response: { 200: object({
      items: { type: 'array', items: suggestionSchema }, total: { type: 'integer' },
      page: { type: 'integer' }, limit: { type: 'integer' },
    }) },
    querystring: object({
      ...filterProps, page: { type: 'integer', minimum: 1, default: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 200, default: 100 },
    }),
  }), async req => {
    const { page, limit } = req.query
    const where = whereFor(req.access, req.query)
    const [rows, total] = await Promise.all([
      prisma.suggestion.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
        skip: (page - 1) * limit, take: limit, include,
      }),
      prisma.suggestion.count({ where }),
    ])
    return { items: rows.map(s => toDto(s, req.access)), total, page, limit }
  })

  app.get('/suggestions/:id', options(app, { response: { 200: suggestionSchema } }), async req => {
    const s = await visibleCard(prisma, req, {
      ...include,
      history: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { fullName: true } } } },
      comments: { orderBy: { createdAt: 'asc' }, include: commentAuthor },
      attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, filename: true, size: true } },
    })
    return toDto(s, req.access)
  })

  app.put('/suggestions/:id', options(app, {
    response: { 200: suggestionSchema },
    body: { ...cardBody, required: [...cardBody.required, 'revision'] },
  }, P.SUGGESTION_CREATE), async req => {
    const result = await prisma.$transaction(async db => {
      const s = await visibleCard(db, req)
      check(s.authorId === req.access.id, 'Изменить заявку может только автор', 403)
      check(['DRAFT', 'REWORK'].includes(s.status), 'На этом этапе редактирование закрыто', 409)
      const data = await cardData(db, req.body, s)
      return db.suggestion.update({
        where: { id: s.id, revision: req.body.revision, status: s.status },
        data: { ...data, revision: { increment: 1 } }, include,
      })
    })
    return toDto(result, req.access)
  })

  app.patch('/suggestions/:id/status', options(app, {
    response: { 200: suggestionSchema },
    description: 'На шаге согласования передайте revision из карточки. IN_PROGRESS согласует один шаг.',
    body: object({
      to: { type: 'string', enum: STATUSES }, comment: text(2000, 0),
      revision: { type: 'integer', minimum: 0 },
    }, ['to']),
  }), async req => {
    const { to, comment, revision } = req.body
    const { updated, events } = await prisma.$transaction(async db => {
      const s = await visibleCard(db, req)
      check(TRANSITIONS[s.status].includes(to), 'Недопустимый переход из ' + s.status + ' в ' + to, 409)
      check(canAct(s, req.access), 'Нет права на решение на этом этапе', 403)
      const latest = s.status === 'DRAFT' && !s.workflowId
        ? await db.workflow.findFirst({ orderBy: { version: 'desc' } }) : null
      const data = decision(s, to, revision, latest)
      const updated = await db.suggestion.update({
        where: { id: s.id, revision: s.revision },
        data: {
          ...data,
          history: { create: {
            fromStatus: s.status, toStatus: data.status, actorId: req.access.id,
            stepName: currentStep(s)?.name, comment: comment?.trim() || null,
          } },
        }, include,
      })
      const events = await notify(db, updated, req.access.id, 'status')
      return { updated, events }
    })
    deliver(req.log, 'suggestion.status', updated, events)
    return toDto(updated, req.access)
  })
}
