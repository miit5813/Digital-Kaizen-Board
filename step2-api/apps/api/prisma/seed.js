import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { ROLE_TEMPLATES } from '../src/permissions.js'

const prisma = new PrismaClient()

const DEPARTMENTS = ['Цех №1', 'Цех №2', 'Склад', 'ОТК', 'Офис']

const CATEGORIES = [
  { name: '5S', color: 'green' },
  { name: 'Экономия', color: 'orange' },
  { name: 'Безопасность', color: 'red' },
  { name: 'Качество', color: 'blue' },
]

async function main() {
  // 1. Шаблонные роли
  const roles = {}
  for (const t of ROLE_TEMPLATES) {
    roles[t.name] = await prisma.role.upsert({
      where: { name: t.name },
      update: { permissions: t.permissions },
      create: { ...t, isSystem: true },
    })
  }

  // 2. Справочники
  for (const name of DEPARTMENTS) {
    await prisma.department.upsert({ where: { name }, update: {}, create: { name } })
  }
  for (const c of CATEGORIES) {
    await prisma.category.upsert({ where: { name: c.name }, update: {}, create: c })
  }

  // 3. Администратор
  const password = process.env.SEED_ADMIN_PASSWORD || 'admin12345'
  const passwordHash = await bcrypt.hash(password, 10)
  const admin = await prisma.user.upsert({
    where: { login: 'admin' },
    update: {},
    create: { login: 'admin', passwordHash, fullName: 'Администратор' },
  })

  await prisma.userRole.upsert({
    where: {
      userId_roleId: { userId: admin.id, roleId: roles['Администратор'].id },
    },
    update: {},
    create: { userId: admin.id, roleId: roles['Администратор'].id },
  })

  console.log('Готово: роли, справочники и администратор')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
