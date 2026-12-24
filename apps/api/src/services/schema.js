const refSchema = {
  type: 'object',
  nullable: true,
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    color: { type: 'string' },
  },
}

export const suggestionSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    code: { type: 'string' },
    revision: { type: 'integer' },
    actions: { type: 'array', items: { type: 'string' } },
    customValues: { type: 'object', additionalProperties: true },
    template: { type: 'object', nullable: true, additionalProperties: true },
    review: { type: 'object', nullable: true, additionalProperties: true },
    comments: { type: 'array', items: { type: 'object', additionalProperties: true } },
    attachments: { type: 'array', items: { type: 'object', additionalProperties: true } },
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
          stepName: { type: 'string', nullable: true },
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
