import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises'
import { prisma } from '../db.js'
import { PERMISSIONS as P } from '../permissions.js'
import { object, text, route, check, clean } from '../services/http.js'
import { visibleCard, commentAuthor, commentDto, whereFor } from '../services/suggestions.js'
import { deliver, notify } from '../services/notifications.js'
import { maxBytes, folder, inspectFile } from '../services/files.js'

export default async function discussionRoutes(app) {
  const path = '/suggestions/:id'
  app.get(path + '/comments', route(app, 'comments'), async req => {
    const s = await visibleCard(prisma, req, {
      comments: { include: commentAuthor, orderBy: { createdAt: 'asc' } },
    })
    return s.comments.map(commentDto)
  })

  app.post(path + '/comments', route(app, 'comments', P.COMMENT_CREATE, {
    body: object({ text: text(2000) }, ['text']),
  }), async (req, reply) => {
    const content = clean(req.body.text, 'Комментарий')
    const { card, row, events } = await prisma.$transaction(async db => {
      const card = await visibleCard(db, req)
      const row = await db.comment.create({
        data: { suggestionId: card.id, authorId: req.access.id, text: content }, include: commentAuthor,
      })
      const events = await notify(db, card, req.access.id, 'comment')
      return { card, row, events }
    })
    deliver(req.log, 'comment.created', card, events)
    return reply.code(201).send(commentDto(row))
  })

  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: maxBytes },
    (_req, body, done) => done(null, body))
  app.post(path + '/attachments', {
    ...route(app, 'attachments', null, {
      consumes: ['application/octet-stream'],
      querystring: object({ filename: text(180) }, ['filename']),
      description: 'Тело запроса — файл до 10 МБ, Content-Type: application/octet-stream',
    }),
    bodyLimit: maxBytes,
  }, async (req, reply) => {
    const s = await visibleCard(prisma, req)
    const author = s.authorId === req.access.id && req.access.permissions.includes(P.SUGGESTION_CREATE)
    check(author || req.access.permissions.includes(P.COMMENT_CREATE), 'Нет права на загрузку', 403)
    const filename = req.query.filename.trim()
    const mime = inspectFile(filename, req.body)
    const id = randomUUID()
    const file = join(folder(), id)
    await mkdir(folder(), { recursive: true })
    await writeFile(file, req.body, { flag: 'wx', mode: 0o600 })
    try {
      const created = await prisma.attachment.create({
        data: { id, filename, mime, size: req.body.length, suggestionId: s.id, authorId: req.access.id },
        select: { id: true, filename: true, size: true },
      })
      return reply.code(201).send(created)
    } catch (error) {
      await unlink(file).catch(() => req.log.warn('Не удалось удалить несохранённый файл'))
      throw error
    }
  })

  app.get(path + '/attachments/:fileId', route(app, 'attachments'), async (req, reply) => {
    const s = await visibleCard(prisma, req)
    const file = await prisma.attachment.findFirst({ where: { id: req.params.fileId, suggestionId: s.id } })
    check(file, 'Вложение не найдено', 404)
    const data = await readFile(join(folder(), file.id)).catch(err => {
      check(err.code !== 'ENOENT', 'Файл отсутствует на диске', 404)
      throw err
    })
    return reply.type(file.mime).header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename)).send(data)
  })

  app.get('/notifications', route(app, 'notifications'), async req => {
    const where = { userId: req.access.id, suggestion: whereFor(req.access) }
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ])
    return { items, unread }
  })
  app.patch('/notifications/:id/read', route(app, 'notifications'), async req => {
    const where = { userId: req.access.id, readAt: null }
    if (req.params.id !== 'all') where.id = req.params.id
    return prisma.notification.updateMany({ where, data: { readAt: new Date() } })
  })
}
