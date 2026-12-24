import { templates } from '../../../shared/templates.js'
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

  for (const { id, category, fields, ...values } of templates) {
    // Повторное заполнение базы сохраняет правки администратора.
    if (await prisma.suggestionTemplate.findFirst({ where: { OR: [{ id }, { name: values.name }] } })) continue
    await prisma.suggestionTemplate.create({
      data: {
        ...values, id,
        category: { connect: { name: category } },
        fields: { create: fields.map((field, position) => ({ ...field, position })) },
      },
    })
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

  // 4. Демо-пользователи (только для разработки): SEED_DEMO=true
  if (process.env.SEED_DEMO === 'true') {
    const demoUsers = [
      { login: 'author1', password: 'author123', fullName: 'Иван Автор', position: 'Оператор', role: 'Автор' },
      { login: 'expert1', password: 'expert123', fullName: 'Мария Эксперт', position: 'Инженер по улучшениям', role: 'Эксперт' },
    ]
    for (const u of demoUsers) {
      const user = await prisma.user.upsert({
        where: { login: u.login },
        update: {},
        create: {
          login: u.login,
          passwordHash: await bcrypt.hash(u.password, 10),
          fullName: u.fullName,
          position: u.position,
        },
      })
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: roles[u.role].id } },
        update: {},
        create: { userId: user.id, roleId: roles[u.role].id },
      })
    }
  }

  console.log('Готово: роли, справочники, шаблоны и администратор')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
