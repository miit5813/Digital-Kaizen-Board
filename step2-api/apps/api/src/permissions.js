export const PERMISSIONS = {
  SUGGESTION_CREATE: 'suggestion.create',
  SUGGESTION_VIEW_ALL: 'suggestion.view_all',
  SUGGESTION_MANAGE: 'suggestion.manage',
  COMMENT_CREATE: 'comment.create',
  WORKFLOW_MANAGE: 'workflow.manage',
  ROLES_MANAGE: 'roles.manage',
  USERS_MANAGE: 'users.manage',
  DICTIONARIES_MANAGE: 'dictionaries.manage',
  REPORTS_VIEW: 'reports.view',
}

export const ALL_PERMISSIONS = Object.values(PERMISSIONS)

// Шаблоны ролей, которые создаёт seed
export const ROLE_TEMPLATES = [
  {
    name: 'Администратор',
    description: 'Полный доступ',
    permissions: ALL_PERMISSIONS,
  },
  {
    name: 'Автор',
    description: 'Подаёт предложения',
    permissions: [PERMISSIONS.SUGGESTION_CREATE, PERMISSIONS.COMMENT_CREATE],
  },
  {
    name: 'Эксперт',
    description: 'Оценивает предложения и меняет их статус',
    permissions: [
      PERMISSIONS.SUGGESTION_VIEW_ALL,
      PERMISSIONS.SUGGESTION_MANAGE,
      PERMISSIONS.COMMENT_CREATE,
    ],
  },
  {
    name: 'Координатор кайдзен',
    description: 'Видит все предложения, меняет статусы, смотрит отчёты',
    permissions: [
      PERMISSIONS.SUGGESTION_VIEW_ALL,
      PERMISSIONS.SUGGESTION_MANAGE,
      PERMISSIONS.COMMENT_CREATE,
      PERMISSIONS.REPORTS_VIEW,
    ],
  },
]
