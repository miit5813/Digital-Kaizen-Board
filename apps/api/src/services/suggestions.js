import { PERMISSIONS as P } from '../permissions.js'
import { check, object, text } from './http.js'
import { canAct, currentStep, workflowInclude } from './workflow.js'

export const STATUSES = [
  'DRAFT', 'IN_REVIEW', 'REWORK', 'REJECTED',
  'APPROVED', 'IN_PROGRESS', 'IMPLEMENTED', 'CLOSED',
]

// Колонки доски на фронтенде
export const COLUMN_BY_STATUS = {
  DRAFT: 'new',
  REWORK: 'new',
  IN_REVIEW: 'review',
  APPROVED: 'progress',
  IN_PROGRESS: 'progress',
  IMPLEMENTED: 'done',
  CLOSED: 'done',
  REJECTED: 'rejected',
}

// Допустимые переходы
export const TRANSITIONS = {
  DRAFT: ['IN_REVIEW'],
  REWORK: ['IN_REVIEW'],
  IN_REVIEW: ['IN_PROGRESS', 'REJECTED', 'REWORK'],
  APPROVED: ['IN_PROGRESS'],
  IN_PROGRESS: ['IMPLEMENTED'],
  IMPLEMENTED: ['CLOSED'],
  REJECTED: [],
  CLOSED: [],
}

export const include = {
  workflow: { include: workflowInclude },
  author: { select: { id: true, fullName: true, position: true } },
  category: { select: { id: true, name: true, color: true } },
  department: { select: { id: true, name: true } },
}

export function toDto(s, access) {
  const step = currentStep(s)
  const dto = {
    id: s.id,
    revision: s.revision,
    template: s.templateSnapshot ?? null,
    customValues: s.customValues,
    actions: canAct(s, access) ? TRANSITIONS[s.status] : [],
    review: step ? {
      name: step.name, index: s.stepIndex + 1, total: s.workflow.steps.length,
      version: s.workflow.version, reviewer: step.role?.name ?? step.users.map(u => u.fullName).join(', '),
    } : null,
    code: `KZ-${s.createdAt.getFullYear()}-${String(s.number).padStart(3, '0')}`,
    number: s.number,
    title: s.title,
    problem: s.problem,
    solution: s.solution,
    effectValue: s.effectValue ?? null,
    effectNote: s.effectNote ?? null,
    status: s.status,
    column: COLUMN_BY_STATUS[s.status],
    category: s.category ?? null,
    department: s.department ?? null,
    author: s.author,
    createdAt: s.createdAt.toISOString(),
  }
  if (s.comments) dto.comments = s.comments.map(commentDto)
  if (s.attachments) dto.attachments = s.attachments
  if (s.history) {
    dto.history = s.history.map((h) => ({
      stepName: h.stepName,
      fromStatus: h.fromStatus ?? null,
      toStatus: h.toStatus,
      comment: h.comment ?? null,
      actorName: h.actor?.fullName ?? '',
      createdAt: h.createdAt.toISOString(),
    }))
  }
  return dto
}

export const commentDto = row => ({
  id: row.id, author: row.author.fullName, text: row.text, createdAt: row.createdAt,
})

export const commentAuthor = { author: { select: { fullName: true } } }

export const filterProps = {
  status: { type: 'string', enum: STATUSES }, categoryId: text(), departmentId: text(),
  q: text(300, 0), from: text(), to: text(), mine: { type: 'boolean' }, templateId: text(),
}

export function whereFor(access, query = {}) {
  const where = {}
  if (!access.permissions.includes(P.SUGGESTION_VIEW_ALL) || query.mine) where.authorId = access.id
  for (const key of ['status', 'categoryId', 'departmentId', 'templateId']) {
    if (query[key]) where[key] = query[key]
  }
  const { from, to, q } = query
  if (from || to) {
    const range = {}
    if (from) range.gte = new Date(from)
    if (to) range.lte = new Date(to.length === 10 ? to + 'T23:59:59.999Z' : to)
    check(Object.values(range).every(d => Number.isFinite(d.getTime())) && !(range.gte > range.lte),
      'Некорректный диапазон дат')
    where.createdAt = range
  }
  if (q) {
    const search = { contains: q, mode: 'insensitive' }
    where.OR = [{ title: search }, { problem: search }, { solution: search }, { author: { fullName: search } }]
  }
  return where
}

export async function visibleCard(db, request, relations = include) {
  const s = await db.suggestion.findUnique({ where: { id: request.params.id }, include: relations })
  check(s, 'Карточка не найдена', 404)
  check(s.authorId === request.access.id || request.access.permissions.includes(P.SUGGESTION_VIEW_ALL),
    'Недостаточно прав', 403)
  return s
}

export const cardBody = object({
  title: text(140, 3), problem: text(10000, 3), solution: text(10000, 3),
  effectValue: text(300), effectNote: text(2000, 0), categoryId: text(), departmentId: text(),
  templateId: text(), templateRevision: { type: 'integer', minimum: 1 },
  customValues: { type: 'object', additionalProperties: true },
  revision: { type: 'integer', minimum: 0 },
}, ['title', 'problem', 'solution', 'effectValue', 'categoryId', 'departmentId'])
