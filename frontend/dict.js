export const PERMISSIONS = {
  create: "suggestion.create",
  viewAll: "suggestion.view_all",
  manage: "suggestion.manage",
  comment: "comment.create"
}

export const COLUMNS = [
  { id: "new", title: "Новые идеи", color: "blue" },
  { id: "review", title: "На рассмотрении", color: "orange" },
  { id: "progress", title: "В работе", color: "purple" },
  { id: "done", title: "Внедрено", color: "green" }
]

export const COLUMN_TO_STATUS = {
  review: "IN_REVIEW",
  progress: "IN_PROGRESS",
  done: "IMPLEMENTED"
}

export const COLUMN_BY_STATUS = {
  DRAFT: "new",
  REWORK: "new",
  IN_REVIEW: "review",
  APPROVED: "progress",
  IN_PROGRESS: "progress",
  IMPLEMENTED: "done",
  CLOSED: "done",
  REJECTED: "rejected"
}

export const TRANSITIONS = {
  DRAFT: ["IN_REVIEW"],
  REWORK: ["IN_REVIEW"],
  IN_REVIEW: ["IN_PROGRESS", "REJECTED", "REWORK"],
  APPROVED: ["IN_PROGRESS"],
  IN_PROGRESS: ["IMPLEMENTED"],
  IMPLEMENTED: ["CLOSED"],
  REJECTED: [],
  CLOSED: []
}

export const STATUS_LABELS = {
  DRAFT: "Черновик",
  IN_REVIEW: "На рассмотрении",
  REWORK: "На доработке",
  REJECTED: "Отклонено",
  APPROVED: "Одобрено",
  IN_PROGRESS: "В работе",
  IMPLEMENTED: "Внедрено",
  CLOSED: "Закрыто"
}
