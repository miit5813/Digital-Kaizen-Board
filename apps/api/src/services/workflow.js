import { PERMISSIONS as P } from '../permissions.js'
import { check } from './http.js'

export const workflowInclude = {
  steps: {
    orderBy: { position: 'asc' },
    include: { users: { select: { id: true, fullName: true } }, role: { select: { name: true } } },
  },
}

export function eligible(permissions) {
  return permissions.includes(P.SUGGESTION_MANAGE) && permissions.includes(P.SUGGESTION_VIEW_ALL)
}

export async function reviewers(db) {
  const users = await db.user.findMany({
    where: { isActive: true, roles: { some: { role: { permissions: { has: P.SUGGESTION_MANAGE } } } } },
    select: { id: true, fullName: true, roles: { include: { role: true } } },
    orderBy: { fullName: 'asc' },
  })
  return users.filter(user => eligible(user.roles.flatMap(r => r.role.permissions)))
}

export function assigned(step, access) {
  if (!step) return true
  return step.roleId ? access.roleIds.includes(step.roleId) : step.users.some(u => u.id === access.id)
}

export function currentStep(s) {
  return s.status === 'IN_REVIEW' ? s.workflow?.steps[s.stepIndex] : undefined
}

export function canAct(s, access) {
  if (s.status === 'DRAFT' || s.status === 'REWORK') {
    return access.id === s.authorId || access.permissions.includes(P.SUGGESTION_MANAGE)
  }
  if (!access.permissions.includes(P.SUGGESTION_MANAGE)) return false
  if (s.status === 'IN_REVIEW' && s.workflow?.steps.length) {
    const step = currentStep(s)
    return Boolean(step && eligible(access.permissions) && assigned(step, access))
  }
  return true
}

// На промежуточном шаге меняется только номер шага, статус остаётся IN_REVIEW.
export function decision(s, to, revision, latest) {
  const step = currentStep(s)
  check((!step && revision === undefined) || revision === s.revision,
    'Карточка изменилась. Откройте её заново', 409)
  const data = { status: to, revision: { increment: 1 } }
  if (to === 'IN_REVIEW') {
    if (s.status === 'DRAFT' && !s.workflowId) data.workflowId = latest?.id ?? null
    data.stepIndex = 0
  } else if (step && to === 'IN_PROGRESS' && s.stepIndex + 1 < s.workflow.steps.length) {
    data.stepIndex = s.stepIndex + 1
    data.status = 'IN_REVIEW'
  }
  return data
}
