import { createHmac } from 'node:crypto'
import { assigned, currentStep, reviewers } from './workflow.js'
import { PERMISSIONS as P } from '../permissions.js'

const labels = {
  IN_REVIEW: 'на рассмотрении', REWORK: 'возвращено на доработку', REJECTED: 'отклонено',
  IN_PROGRESS: 'в работе', IMPLEMENTED: 'внедрено', CLOSED: 'закрыто',
}

// Уведомления создаются в той же транзакции, что и решение или комментарий.
export async function notify(db, s, actorId, event) {
  const step = currentStep(s)
  const recipients = new Set([s.authorId])
  if (s.status === 'IN_REVIEW') {
    for (const person of await reviewers(db)) {
      if (assigned(step, { id: person.id, roleIds: person.roles.map(r => r.roleId) })) {
        recipients.add(person.id)
      }
    }
  }
  if (event === 'comment') {
    const participants = await db.user.findMany({
      where: {
        isActive: true, comments: { some: { suggestionId: s.id } },
        roles: { some: { role: { permissions: { has: P.SUGGESTION_VIEW_ALL } } } },
      }, select: { id: true },
    })
    for (const user of participants) recipients.add(user.id)
  }
  recipients.delete(actorId)
  if (!recipients.size) return []
  const detail = event === 'comment' ? 'новый комментарий' :
    labels[s.status] + (step ? ' · ' + step.name : '')
  const message = 'Предложение №' + s.number + ' — ' + detail
  const data = [...recipients].map(userId => ({ userId, suggestionId: s.id, message }))
  await db.notification.createMany({ data })
  if (!process.env.SMTP_URL) return []
  const addresses = await db.user.findMany({
    where: { id: { in: [...recipients] }, isActive: true, email: { not: null } }, select: { email: true },
  })
  return addresses.map(({ email }) => ({ email, message }))
}

async function sendMail(events) {
  const { default: nodemailer } = await import('nodemailer')
  const mailer = nodemailer.createTransport(process.env.SMTP_URL)
  for (const { email, message } of events) {
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)) continue
    await mailer.sendMail({ from: process.env.SMTP_FROM, to: email, subject: 'Доска кайдзен', text: message })
  }
}

async function webhook(event, s) {
  const url = new URL(process.env.WEBHOOK_URL)
  if (url.protocol !== 'https:' || !process.env.WEBHOOK_SECRET) throw new Error('Проверьте параметры вебхука')
  const body = JSON.stringify({ event, id: s.id, number: s.number, status: s.status, revision: s.revision, time: Date.now() })
  const signature = createHmac('sha256', process.env.WEBHOOK_SECRET).update(body).digest('hex')
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', body, signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', 'X-Kaizen-Signature': signature },
  })
  await response.body?.cancel()
  if (!response.ok) throw new Error('Ошибка приёма вебхука')
}

// Внешние интеграции отключены по умолчанию. Сбой сети не откатывает сохранённую заявку.
export function deliver(log, event, s, events = []) {
  if (process.env.WEBHOOK_URL) webhook(event, s).catch(() => log.warn('Вебхук не доставлен'))
  if (events.length) sendMail(events).catch(() => log.warn('Письмо не доставлено. Проверьте SMTP и nodemailer'))
}
