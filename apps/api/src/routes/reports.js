import { prisma } from '../db.js'
import { PERMISSIONS } from '../permissions.js'
import { object, route } from '../services/http.js'
import { filterProps, whereFor } from '../services/suggestions.js'
import { csv, table, xlsx } from '../services/export.js'
import { types } from '../services/files.js'

export default async function reportRoutes(app) {
  const report = props => route(app, 'reports', PERMISSIONS.REPORTS_VIEW, {
    querystring: object({ ...filterProps, ...props }),
  })

  app.get('/dashboard', report(), async req => {
    const where = whereFor(req.access, req.query)
    const [stats, recent] = await Promise.all([
      prisma.suggestion.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.suggestion.count({ where: {
        AND: [where, { createdAt: { gte: new Date(Date.now() - 30 * 86400000) } }],
      } }),
    ])
    const counts = Object.fromEntries(stats.map(row => [row.status, row._count._all]))
    return {
      total: Object.values(counts).reduce((a, b) => a + b, 0), recent, counts,
      inWork: (counts.IN_PROGRESS ?? 0) + (counts.APPROVED ?? 0),
      done: (counts.IMPLEMENTED ?? 0) + (counts.CLOSED ?? 0),
    }
  })

  app.get('/reports/export', report({ format: { type: 'string', enum: ['csv', 'xlsx'], default: 'csv' } }),
    async (req, reply) => {
      const items = await prisma.suggestion.findMany({
        where: whereFor(req.access, req.query), orderBy: { number: 'asc' },
        include: { category: true, department: true, author: { select: { fullName: true } } },
      })
      const rows = table(items)
      const format = req.query.format
      reply.header('Content-Disposition', 'attachment; filename="kaizen.' + format + '"')
      return format === 'csv' ? reply.type('text/csv; charset=utf-8').send(csv(rows))
        : reply.type(types.xlsx).send(xlsx(rows))
    })
}
