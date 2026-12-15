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

// Допустимые переходы (упрощённый процесс, без конструктора шагов)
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
  author: { select: { id: true, fullName: true, position: true } },
  category: { select: { id: true, name: true, color: true } },
  department: { select: { id: true, name: true } },
}

export function toDto(s) {
  const dto = {
    id: s.id,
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
  if (s.history) {
    dto.history = s.history.map((h) => ({
      fromStatus: h.fromStatus ?? null,
      toStatus: h.toStatus,
      comment: h.comment ?? null,
      actorName: h.actor?.fullName ?? '',
      createdAt: h.createdAt.toISOString(),
    }))
  }
  return dto
}
