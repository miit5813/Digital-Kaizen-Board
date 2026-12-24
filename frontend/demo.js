import { templates } from '../shared/templates.js'
import { COLUMN_BY_STATUS, PERMISSIONS, TRANSITIONS } from "./dict.js"

const KEY = "kaizen.demo.v1"
const DAY = 864e5

const DEPARTMENTS = [
  { id: "dep-1", name: "Цех №1" },
  { id: "dep-2", name: "Цех №2" },
  { id: "dep-3", name: "Склад" },
  { id: "dep-4", name: "ОТК" },
  { id: "dep-5", name: "Офис" }
]

const CATEGORIES = [
  { id: "cat-5s", name: "5S", color: "green" },
  { id: "cat-savings", name: "Экономия", color: "orange" },
  { id: "cat-safety", name: "Безопасность", color: "red" },
  { id: "cat-quality", name: "Качество", color: "blue" }
]

export const DEMO_USERS = {
  director: {
    id: "demo-director",
    login: "director",
    fullName: "Амин Бекеров",
    position: "Директор по производству",
    roles: ["Директор"],
    permissions: Object.values(PERMISSIONS)
  },
  employee: {
    id: "demo-employee",
    login: "employee",
    fullName: "Сергей Морозов",
    position: "Цех №1, оператор ЧПУ",
    roles: ["Сотрудник"],
    permissions: [PERMISSIONS.create, PERMISSIONS.comment]
  }
}

const PEOPLE = {
  sergey: { id: "demo-employee", fullName: "Сергей Морозов", position: "Цех №1, оператор ЧПУ" },
  andrey: { id: "demo-andrey", fullName: "Андрей Волков", position: "Цех №2, наладчик" },
  pavel: { id: "demo-pavel", fullName: "Павел Орлов", position: "Склад, кладовщик" },
  irina: { id: "demo-irina", fullName: "Ирина Ким", position: "ОТК, контролёр" }
}

const CHAINS = {
  DRAFT: [],
  IN_REVIEW: ["IN_REVIEW"],
  IN_PROGRESS: ["IN_REVIEW", "IN_PROGRESS"],
  IMPLEMENTED: ["IN_REVIEW", "IN_PROGRESS", "IMPLEMENTED"]
}

const pad = value => String(value).padStart(3, "0")
const wait = value => new Promise(resolve => setTimeout(() => resolve(value), 80))
const toDay = iso => {
  let date = new Date(iso)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}
const fail = (status, message) => Promise.reject(Object.assign(new Error(message), { status }))

const buildSeed = () => {
  const rows = [
    ["Маркировка зон хранения инструмента на станках ЧПУ", "cat-5s", "dep-1", "sergey", "DRAFT", 3, "−15 мин", "/смена на поиск", "Инструмент хранится без разметки, операторы тратят время на поиск после смены.", "Нанести цветную разметку и установить теневые панели с контурами инструмента."],
    ["Единые стеллажи для оснастки на складе", "cat-5s", "dep-3", "pavel", "IN_REVIEW", 6, "−20 мин", "/смена на выдачу", "Оснастка лежит в разных местах, выдача занимает много времени.", "Закрепить за каждой группой оснастки отдельный стеллаж с маркировкой."],
    ["Сигнальная разметка проездов для погрузчиков", "cat-safety", "dep-3", "sergey", "IN_REVIEW", 9, "−1 инцидент", "/квартал", "Проезды погрузчиков пересекаются с пешеходными зонами.", "Нанести сигнальную разметку и установить зеркала на перекрёстках."],
    ["Модернизация аспирации на участке резки", "cat-safety", "dep-2", "andrey", "IN_PROGRESS", 24, "−1 риск", "/участок", "Пыль от резки остаётся в рабочей зоне.", "Заменить воздуховоды и добавить второй вытяжной узел.", 60],
    ["Переход на многоразовую тару при перевозке заготовок", "cat-savings", "dep-3", "pavel", "DRAFT", 12, "−36 тыс. ₽", "/квартал", "Картонная тара используется один раз и стоит дорого.", "Закупить пластиковые контейнеры и ввести оборот тары."],
    ["Автоматизация ежедневного отчёта по браку", "cat-quality", "dep-4", "irina", "IN_REVIEW", 15, "−40 мин", "/день", "Отчёт собирается вручную из нескольких таблиц.", "Свести данные в одну форму с автоматическим подсчётом."],
    ["Оптимизация раскроя металла", "cat-savings", "dep-1", "sergey", "IMPLEMENTED", 38, "−8% отходов", "/месяц", "При раскрое листа остаётся много обрезков.", "Использовать карты раскроя с совмещением деталей."]
  ]

  const items = rows.map(([title, categoryId, departmentId, person, status, days, effectValue, effectNote, problem, solution, progress], index) => {
    let createdAt = new Date(Date.now() - days * DAY).toISOString()
    let author = PEOPLE[person]
    let history = [{ fromStatus: null, toStatus: "DRAFT", comment: null, actorName: author.fullName, createdAt }]
    let previous = "DRAFT"

    CHAINS[status].forEach((step, order) => {
      let at = new Date(Date.parse(createdAt) + (order + 1) * DAY).toISOString()
      let actorName = step === "IN_REVIEW" ? author.fullName : DEMO_USERS.director.fullName
      history.push({ fromStatus: previous, toStatus: step, comment: null, actorName, createdAt: at })
      previous = step
    })

    return {
      id: `demo-${index + 1}`,
      number: index + 1,
      title,
      problem,
      solution,
      effectValue,
      effectNote,
      status,
      category: CATEGORIES.find(entry => entry.id === categoryId),
      department: DEPARTMENTS.find(entry => entry.id === departmentId),
      author,
      createdAt,
      history,
      progress: status === "IMPLEMENTED" ? 100 : progress ?? 0,
      comments: []
    }
  })

  return { nextNumber: items.length + 1, items }
}

const write = data => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    return
  }
}

const read = () => {
  let raw = null
  let data = null

  try {
    raw = localStorage.getItem(KEY)
    data = raw ? JSON.parse(raw) : null
  } catch {
    data = null
  }

  if (data?.items) return data

  data = buildSeed()
  write(data)
  return data
}

export const createDemoSource = role => {
  const user = DEMO_USERS[role] ?? DEMO_USERS.employee
  const can = permission => user.permissions.includes(permission)
  const present = item => ({
    ...structuredClone(item),
    code: `KZ-${new Date(item.createdAt).getFullYear()}-${pad(item.number)}`,
    column: COLUMN_BY_STATUS[item.status]
  })
  const canSee = item => can(PERMISSIONS.viewAll) || item.author.id === user.id

  return {
    mode: "demo",
    progress: true,
    comments: true,
    deletable: true,
    init: () =>
      wait({
        user: structuredClone(user),
        departments: structuredClone(DEPARTMENTS),
        categories: structuredClone(CATEGORIES),
        templates: templates.map(t => ({ ...t, categoryId: CATEGORIES.find(c => c.name === t.category).id }))
      }),
    list: filters => {
      let { categoryId, departmentId, q, from, to } = filters
      let query = (q ?? "").trim().toLowerCase()

      let items = read()
        .items.filter(item => {
          let day = toDay(item.createdAt)
          return (
            canSee(item) &&
            (!filters.status || item.status === filters.status) &&
            (!categoryId || item.category.id === categoryId) &&
            (!departmentId || item.department.id === departmentId) &&
            (!from || day >= from) &&
            (!to || day <= to) &&
            (!query ||
              [item.title, item.problem, item.solution, item.author.fullName].some(value =>
                value.toLowerCase().includes(query)
              ))
          )
        })
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(present)

      return wait(items)
    },
    get: id => {
      let item = read().items.find(entry => entry.id === id)
      if (!item) return fail(404, "Карточка не найдена")
      if (!canSee(item)) return fail(403, "Недостаточно прав")
      return wait(present(item))
    },
    create: data => {
      if (!can(PERMISSIONS.create)) return fail(403, "Недостаточно прав")

      let store = read()
      let category = CATEGORIES.find(entry => entry.id === data.categoryId)
      let department = DEPARTMENTS.find(entry => entry.id === data.departmentId)
      if (!category || !department) return fail(400, "Неизвестная категория или отдел")

      let short = ["title", "problem", "solution"].some(key => (data[key] ?? "").trim().length < 3)
      if (short) return fail(400, "Название, проблема и решение должны быть не короче 3 символов")

      let createdAt = new Date().toISOString()
      let item = {
        id: `demo-${store.nextNumber}`,
        number: store.nextNumber,
        template: templates.find(t => t.id === data.templateId) ?? null,
        customValues: data.customValues ?? {},
        title: data.title,
        problem: data.problem,
        solution: data.solution,
        effectValue: data.effectValue,
        effectNote: data.effectNote ?? null,
        status: "DRAFT",
        category,
        department,
        author: { id: user.id, fullName: user.fullName, position: user.position },
        createdAt,
        history: [{ fromStatus: null, toStatus: "DRAFT", comment: null, actorName: user.fullName, createdAt }],
        progress: 0,
        comments: []
      }

      store.nextNumber += 1
      store.items.unshift(item)
      write(store)
      return wait(present(item))
    },
    edit: (id, data) => {
      const store = read()
      const item = store.items.find(entry => entry.id === id)
      if (!item || item.author.id !== user.id || !['DRAFT', 'REWORK'].includes(item.status)) {
        return fail(403, 'Редактирование недоступно')
      }
      Object.assign(item, data, {
        department: DEPARTMENTS.find(d => d.id === data.departmentId),
        category: CATEGORIES.find(c => c.id === data.categoryId),
      })
      write(store)
      return wait(present(item))
    },
    move: (id, to, comment) => {
      let store = read()
      let item = store.items.find(entry => entry.id === id)
      if (!item) return fail(404, "Карточка не найдена")

      if (!(TRANSITIONS[item.status] ?? []).includes(to)) {
        return fail(409, `Переход из статуса ${item.status} в ${to} недопустим`)
      }

      let authorSubmits = item.author.id === user.id && to === "IN_REVIEW"
      if (!can(PERMISSIONS.manage) && !authorSubmits) return fail(403, "Недостаточно прав")

      item.history.push({
        fromStatus: item.status,
        toStatus: to,
        comment: comment ?? null,
        actorName: user.fullName,
        createdAt: new Date().toISOString()
      })
      item.status = to
      item.progress = to === "IMPLEMENTED" ? 100 : 0
      write(store)
      return wait(present(item))
    },
    remove: id => {
      let store = read()
      let index = store.items.findIndex(entry => entry.id === id)
      if (index === -1) return fail(404, "Карточка не найдена")

      let item = store.items[index]
      let own = item.author.id === user.id && COLUMN_BY_STATUS[item.status] === "new"
      if (!can(PERMISSIONS.manage) && !own) return fail(403, "Недостаточно прав")

      store.items.splice(index, 1)
      write(store)
      return wait(null)
    },
    setProgress: (id, value) => {
      if (!can(PERMISSIONS.manage)) return fail(403, "Недостаточно прав")

      let store = read()
      let item = store.items.find(entry => entry.id === id)
      if (!item) return fail(404, "Карточка не найдена")

      item.progress = value
      write(store)
      return wait(present(item))
    },
    addComment: (id, text) => {
      if (!can(PERMISSIONS.comment)) return fail(403, "Недостаточно прав")

      let store = read()
      let item = store.items.find(entry => entry.id === id)
      if (!item) return fail(404, "Карточка не найдена")

      let comment = { author: user.fullName, text, createdAt: new Date().toISOString() }
      item.comments.push(comment)
      write(store)
      return wait(comment)
    }
  }
}
