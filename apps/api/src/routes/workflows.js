import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'
import { check, clean, object, route, text } from '../services/http.js'
import { reviewers, workflowInclude } from '../services/workflow.js'

export default async function workflowRoutes(app) {
  const options = schema => route(app, 'workflows', PERMISSIONS.WORKFLOW_MANAGE, schema)
  app.get('/workflows', options(), async () =>
    prisma.workflow.findMany({ orderBy: { version: 'desc' }, include: workflowInclude }))

  app.get('/workflows/reviewers', options(), async () => {
    const people = await reviewers(prisma)
    const roles = new Map()
    for (const user of people) {
      for (const { role } of user.roles) roles.set(role.id, { id: role.id, name: role.name })
    }
    return {
      users: people.map(({ id, fullName }) => ({ id, fullName })),
      roles: [...roles.values()],
    }
  })

  app.post('/workflows', options({
    body: object({
      name: text(100, 2),
      steps: { type: 'array', maxItems: 25, items: object({
        name: text(), roleId: text(), userIds: { type: 'array', uniqueItems: true, items: text() },
      }, ['name']) },
    }, ['name', 'steps']),
  }), async (request, reply) => {
    const people = await reviewers(prisma)
    const steps = request.body.steps.map(({ name, roleId, userIds = [] }, position) => {
      check(Boolean(roleId) !== Boolean(userIds.length), 'Укажите либо роль, либо сотрудников')
      const data = { name: clean(name, 'Этап'), position }
      if (roleId) {
        check(people.some(u => u.roles.some(r => r.roleId === roleId)), 'У роли нет доступных согласующих')
        return { ...data, role: { connect: { id: roleId } } }
      }
      check(userIds.every(id => people.some(u => u.id === id)), 'Нужны активные сотрудники с правами просмотра и управления')
      return { ...data, users: { connect: userIds.map(id => ({ id })) } }
    })
    const result = await prisma.workflow.create({
      data: { name: clean(request.body.name, 'Маршрут', 2), steps: { create: steps } },
      include: workflowInclude,
    })
    return reply.code(201).send(result)
  })
}
