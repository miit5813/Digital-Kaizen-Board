import { createApiSource } from "./api.js"
import { createDemoSource } from "./demo.js"
import { clearSession, getSession } from "./session.js"
import { COLUMNS, COLUMN_TO_STATUS, PERMISSIONS, STATUS_LABELS } from "./dict.js"

const session = getSession()

if (!session) {
  location.replace("login.html")
  throw new Error("Нет активной сессии")
}

const source = session.mode === "demo" ? createDemoSource(session.role) : createApiSource(session.token)

const months = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]
const year = new Date().getFullYear()

const periods = [
  { id: `q4-${year}`, label: `Q4 ${year}`, long: `Q4 ${year} (октябрь-декабрь)`, from: new Date(year, 9, 1), to: new Date(year + 1, 0, 1) },
  { id: `q3-${year}`, label: `Q3 ${year}`, long: `Q3 ${year} (июль-сентябрь)`, from: new Date(year, 6, 1), to: new Date(year, 9, 1) },
  { id: `y-${year}`, label: `${year} год`, long: `${year} год`, from: new Date(year, 0, 1), to: new Date(year + 1, 0, 1) },
  { id: "all", label: "Все время", long: "Все время", from: null, to: null }
]

const state = {
  user: null,
  departments: [],
  categories: [],
  items: [],
  loading: true,
  view: "board",
  dragId: null,
  requestId: 0,
  filters: { department: "all", category: "all", period: periods[0].id, search: "", mine: false }
}

const $ = (selector, root = document) => root.querySelector(selector)

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]))

const icons = {
  document: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8 12 3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path d="m5 12 5 5 9-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="m3 17 6-6 4 4 8-8M15 7h6v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
}

const has = permission => Boolean(state.user?.permissions.includes(permission))
const columnOf = id => COLUMNS.find(column => column.id === id)
const getInitials = name => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase() || "").join("")
const formatDate = value => {
  let date = new Date(value)
  return `${date.getDate()} ${months[date.getMonth()]}`
}
const formatDateFull = value =>
  new Date(value).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })
const formatDateTime = value =>
  new Date(value).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
const daysAgo = value => (Date.now() - new Date(value).getTime()) / 864e5
const toIsoDate = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

const isOwn = item => item.author?.id === state.user?.id
const canDelete = item =>
  Boolean(source.deletable) && (has(PERMISSIONS.manage) || (isOwn(item) && item.column === "new"))
const canMove = item => has(PERMISSIONS.manage) || (has(PERMISSIONS.create) && isOwn(item) && item.column === "new")

const localize = message => message.replace(/\b[A-Z]{3,}(?:_[A-Z]+)*\b/g, code => STATUS_LABELS[code] ?? code)

const showToast = message => {
  let toast = document.createElement("div")
  toast.className = "toast"
  toast.textContent = localize(message)
  $("#toasts").append(toast)
  setTimeout(() => toast.remove(), 4500)
}

const buildQuery = () => {
  let { department, category, period, search } = state.filters
  let range = periods.find(item => item.id === period)

  return {
    departmentId: department === "all" ? "" : department,
    categoryId: category === "all" ? "" : category,
    q: search.trim(),
    from: range.from ? toIsoDate(range.from) : "",
    to: range.to ? toIsoDate(new Date(range.to.getTime() - 864e5)) : ""
  }
}

const visibleItems = () => (state.filters.mine ? state.items.filter(isOwn) : state.items)

const renderFilters = () => {
  let optionList = (items, current) =>
    items
      .map(([value, label]) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`)
      .join("")

  $("#f-dept").innerHTML = optionList([["all", "Все"], ...state.departments.map(item => [item.id, item.name])], state.filters.department)
  $("#f-cat").innerHTML = optionList([["all", "Все"], ...state.categories.map(item => [item.id, item.name])], state.filters.category)
  $("#f-period").innerHTML = optionList(periods.map(item => [item.id, item.label]), state.filters.period)
  $("#period-chip-text").textContent = `Период: ${periods.find(item => item.id === state.filters.period).long}`
}

const renderKpis = () => {
  let items = visibleItems()
  let total = items.length
  let inWork = items.filter(item => item.column === "progress").length
  let done = items.filter(item => item.column === "done").length
  let recent = items.filter(item => daysAgo(item.createdAt) <= 30).length
  let share = count => (total ? `${Math.round((count / total) * 100)}% от всех` : "нет данных")

  let cards = [
    { color: "blue", icon: icons.document, value: total, label: "Всего предложений", note: `+${recent} за месяц` },
    { color: "yellow", icon: icons.gear, value: inWork, label: "На стадии внедрения", note: share(inWork) },
    { color: "green", icon: icons.gear, value: done, label: "Успешно завершено", note: share(done) }
  ]

  $("#kpis").innerHTML = cards
    .map(
      card => `
    <article class="kpi">
      <span class="kpi__icon kpi__icon--${card.color}">${card.icon}</span>
      <div class="kpi__body">
        <div class="kpi__value"><b>${card.value}</b></div>
        <div class="kpi__label">${card.label}</div>
        <div class="kpi__delta">${icons.up} ${card.note}</div>
      </div>
    </article>`
    )
    .join("")
}

const renderCard = item => {
  let color = item.category?.color || "blue"
  let tag =
    item.column === "done"
      ? `<span class="tag tag--green">${icons.check} Внедрено</span>`
      : `<span class="tag tag--${color}">${icons.check} ${escapeHtml(item.category?.name || "Без категории")}</span>`
  let progress =
    item.column === "progress" && typeof item.progress === "number"
      ? `<div class="progress">
          <div class="progress__row"><span>Готовность</span><b>${item.progress}%</b></div>
          <div class="progress__bar" role="progressbar" aria-valuenow="${item.progress}" aria-valuemin="0" aria-valuemax="100"><i style="width:${item.progress}%"></i></div>
        </div>`
      : ""

  return `
    <article class="card card--${columnOf(item.column).color}" data-id="${escapeHtml(item.id)}" tabindex="0"
             draggable="${canMove(item)}" aria-label="${escapeHtml(`${item.code}: ${item.title}`)}">
      <div class="card__id">${escapeHtml(item.code)}</div>
      <h3 class="card__title">${escapeHtml(item.title)}</h3>
      ${tag}
      <div class="effect">
        <div class="effect__head">ОЖИДАЕМЫЙ ЭФФЕКТ</div>
        <div class="effect__val"><b>${escapeHtml(item.effectValue || "—")}</b> <i>${escapeHtml(item.effectNote || "")}</i></div>
      </div>
      ${progress}
      <footer class="card__foot">
        <span class="avatar">${escapeHtml(getInitials(item.author.fullName))}</span>
        <span class="who"><b>${escapeHtml(item.author.fullName)}</b><small>${escapeHtml(item.author.position || "")}</small></span>
        <time class="date" datetime="${escapeHtml(item.createdAt)}">${icons.clock} ${formatDate(item.createdAt)}</time>
      </footer>
    </article>`
}

const renderBoard = () => {
  let items = visibleItems()

  $("#view").innerHTML = `
    <div class="board">
      ${COLUMNS.map(column => {
        let columnItems = items.filter(item => item.column === column.id)
        let canDrop = has(PERMISSIONS.manage) || (column.id === "review" && has(PERMISSIONS.create))
        let footer =
          column.id === "new"
            ? has(PERMISSIONS.create)
              ? '<button class="drop" type="button" data-action="add"><span class="plus">+</span> Добавить идею</button>'
              : ""
            : canDrop
              ? '<div class="drop drop--static"><span class="plus">+</span> Переместить сюда</div>'
              : ""
        let body = state.loading
          ? '<div class="skeleton"></div><div class="skeleton"></div>'
          : columnItems.map(renderCard).join("") || '<p class="empty">Нет предложений</p>'

        return `
          <section class="col col--${column.color}" data-col="${column.id}" aria-label="${escapeHtml(column.title)}">
            <header class="col__head">
              <h2><i class="dot"></i>${escapeHtml(column.title)}:</h2>
              <span class="count">${state.loading ? "…" : columnItems.length}</span>
            </header>
            <div class="col__list">${body}</div>
            ${footer}
          </section>`
      }).join("")}
    </div>`
}

const renderList = () => {
  let items = visibleItems()

  $("#view").innerHTML = `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>ID</th><th>Предложение</th><th>Категория</th><th>Статус</th><th>Эффект</th><th>Автор</th><th>Дата</th></tr></thead>
        <tbody>
          ${
            items.length
              ? items
                  .map(
                    item => `
              <tr data-id="${escapeHtml(item.id)}" tabindex="0">
                <td class="mono">${escapeHtml(item.code)}</td>
                <td class="t-title">${escapeHtml(item.title)}</td>
                <td><span class="tag tag--${item.category?.color || "blue"}">${icons.check} ${escapeHtml(item.category?.name || "—")}</span></td>
                <td><span class="status status--${columnOf(item.column).color}"><i class="dot"></i>${escapeHtml(columnOf(item.column).title)}</span></td>
                <td>${escapeHtml(item.effectValue || "—")} <small>${escapeHtml(item.effectNote || "")}</small></td>
                <td>${escapeHtml(item.author.fullName)}<small class="block">${escapeHtml(item.department?.name || "")}</small></td>
                <td>${formatDate(item.createdAt)}</td>
              </tr>`
                  )
                  .join("")
              : '<tr><td colspan="7" class="empty">Нет предложений</td></tr>'
          }
        </tbody>
      </table>
    </div>`
}

const render = () => {
  if (!state.user) return

  renderFilters()
  renderKpis()
  state.view === "board" ? renderBoard() : renderList()

  $("#v-board").classList.toggle("is-active", state.view === "board")
  $("#v-list").classList.toggle("is-active", state.view === "list")
  $("#v-board").setAttribute("aria-pressed", state.view === "board")
  $("#v-list").setAttribute("aria-pressed", state.view === "list")
}

const loadItems = () => {
  let requestId = ++state.requestId
  state.loading = true
  render()

  return source
    .list(buildQuery())
    .then(items => {
      if (requestId !== state.requestId) return
      state.items = items.filter(item => item.column !== "rejected")
      state.loading = false
      render()
    })
    .catch(error => {
      if (requestId !== state.requestId) return
      state.items = []
      state.loading = false
      render()
      showToast(error.message)
    })
}

const moveItem = (id, column) => {
  let item = state.items.find(entry => entry.id === id)
  if (!item || item.column === column) return Promise.resolve()

  if (column === "new") {
    showToast("Назад в «Новые идеи» перенос запрещён: идею можно только продвигать дальше")
    return Promise.resolve()
  }

  let previous = item.column
  item.column = column
  render()

  return source
    .move(id, COLUMN_TO_STATUS[column])
    .then(updated => {
      Object.assign(item, updated)
      render()
      showToast(`${item.code} → «${columnOf(item.column).title}»`)
    })
    .catch(error => {
      item.column = previous
      render()
      showToast(error.message)
    })
}

let lastFocus = null

const openModal = html => {
  lastFocus = document.activeElement
  $("#modal-root").innerHTML = `<div class="overlay" data-overlay><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`
  document.body.classList.add("no-scroll")
  return $(".modal", $("#modal-root"))
}

const closeModal = () => {
  $("#modal-root").innerHTML = ""
  document.body.classList.remove("no-scroll")
  lastFocus?.focus?.()
  lastFocus = null
}

const openCreateModal = () => {
  let departmentOptions = state.departments.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")
  let categoryOptions = state.categories.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")

  let modal = openModal(`
    <form class="create-form" novalidate>
      <header class="modal__head">
        <h2>Новое предложение</h2>
        <button type="button" class="icon-btn" data-close aria-label="Закрыть">✕</button>
      </header>
      <div class="modal__body grid2">
        <label class="span2">Название идеи *<input name="title" minlength="3" maxlength="140" required placeholder="Коротко: что улучшаем"><em class="err" hidden></em></label>
        <label>Категория *<select name="categoryId" required>${categoryOptions}</select></label>
        <label>Отдел *<select name="departmentId" required>${departmentOptions}</select></label>
        <label class="span2">Текущая проблема *<textarea name="problem" minlength="3" rows="3" required placeholder="Что сейчас не так?"></textarea><em class="err" hidden></em></label>
        <label class="span2">Предлагаемое решение *<textarea name="solution" minlength="3" rows="3" required placeholder="Что предлагаете сделать?"></textarea><em class="err" hidden></em></label>
        <label>Ожидаемый эффект *<input name="effectValue" required placeholder="−15 мин"><em class="err" hidden></em></label>
        <label>Пояснение к эффекту<input name="effectNote" placeholder="/смена на поиск"></label>
      </div>
      <footer class="modal__foot">
        <button type="button" class="btn btn--ghost" data-close>Отмена</button>
        <button class="btn btn--primary" type="submit">Добавить предложение</button>
      </footer>
    </form>`)

  let form = $(".create-form", modal)
  let submit = $("[type=submit]", form)

  form.addEventListener("submit", event => {
    event.preventDefault()

    let valid = true
    form.querySelectorAll("input, textarea").forEach(field => {
      let error = field.parentElement.querySelector(".err")
      let message = field.validity.valueMissing ? "Заполните поле" : field.validity.tooShort ? "Минимум 3 символа" : ""
      field.classList.toggle("invalid", Boolean(message))
      if (error) {
        error.hidden = !message
        error.textContent = message
      }
      if (message) valid = false
    })

    if (!valid) {
      form.querySelector(".invalid")?.focus()
      return
    }

    let data = Object.fromEntries(new FormData(form))
    let payload = {
      title: data.title.trim(),
      problem: data.problem.trim(),
      solution: data.solution.trim(),
      effectValue: data.effectValue.trim(),
      categoryId: data.categoryId,
      departmentId: data.departmentId
    }
    if (data.effectNote.trim()) payload.effectNote = data.effectNote.trim()

    submit.disabled = true
    submit.textContent = "Отправка…"

    source
      .create(payload)
      .then(created => {
        state.items.unshift(created)
        closeModal()
        render()
        showToast(`Предложение ${created.code} добавлено`)
      })
      .catch(error => {
        submit.disabled = false
        submit.textContent = "Добавить предложение"
        showToast(error.message)
      })
  })

  $("input", form)?.focus()
}

const historyHtml = history =>
  history
    .map(entry => {
      let step = entry.fromStatus
        ? `${STATUS_LABELS[entry.fromStatus] || entry.fromStatus} → ${STATUS_LABELS[entry.toStatus] || entry.toStatus}`
        : `Создано · ${STATUS_LABELS[entry.toStatus] || entry.toStatus}`
      return `<li><b>${escapeHtml(step)}</b><small>${escapeHtml(entry.actorName)} · ${formatDateTime(entry.createdAt)}</small>${
        entry.comment ? `<p>${escapeHtml(entry.comment)}</p>` : ""
      }</li>`
    })
    .join("")

const commentHtml = comment => `
  <li class="comment">
    <span class="avatar avatar--sm">${escapeHtml(getInitials(comment.author))}</span>
    <div><b>${escapeHtml(comment.author)}</b> <small>${formatDateTime(comment.createdAt)}</small><p>${escapeHtml(comment.text)}</p></div>
  </li>`

const openDetailsModal = id => {
  let item = state.items.find(entry => entry.id === id)
  if (!item) return

  let color = item.category?.color || "blue"
  let moveOptions = COLUMNS.filter(column => column.id !== "new" && column.id !== item.column)
    .map(column => `<option value="${column.id}">${escapeHtml(column.title)}</option>`)
    .join("")
  let showMove = canMove(item)
  let showProgress = source.progress && has(PERMISSIONS.manage) && item.column === "progress"

  let modal = openModal(`
    <header class="modal__head">
      <div><div class="card__id">${escapeHtml(item.code)}</div><h2>${escapeHtml(item.title)}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Закрыть">✕</button>
    </header>
    <div class="modal__body">
      <div class="chips">
        <span class="tag tag--${color}">${icons.check} ${escapeHtml(item.category?.name || "Без категории")}</span>
        <span class="status status--${columnOf(item.column).color}"><i class="dot"></i>${escapeHtml(columnOf(item.column).title)}</span>
      </div>
      <dl class="dl">
        <dt>Проблема</dt><dd>${escapeHtml(item.problem)}</dd>
        <dt>Решение</dt><dd>${escapeHtml(item.solution)}</dd>
        <dt>Ожидаемый эффект</dt><dd><b>${escapeHtml(item.effectValue || "—")}</b> ${escapeHtml(item.effectNote || "")}</dd>
        <dt>Автор</dt><dd>${escapeHtml(item.author.fullName)}${item.author.position ? `, ${escapeHtml(item.author.position)}` : ""}</dd>
        <dt>Отдел</dt><dd>${escapeHtml(item.department?.name || "—")}</dd>
        <dt>Подано</dt><dd>${formatDateFull(item.createdAt)}</dd>
      </dl>
      ${
        showMove || showProgress
          ? `<div class="ctl">
        ${showMove ? `<label>Перенести в<select class="d-move"><option value="">Выберите этап…</option>${moveOptions}</select></label>` : ""}
        ${showProgress ? `<label>Готовность: <b class="d-prog-val">${item.progress}%</b><input class="d-prog" type="range" min="0" max="100" step="1" value="${item.progress}"></label>` : ""}
      </div>`
          : ""
      }
      <section class="history"><h3>Журнал статусов</h3><ul class="d-history"><li class="muted">Загрузка…</li></ul></section>
      ${
        source.comments
          ? `<section class="comments"><h3>Обсуждение</h3><ul class="d-comments"></ul>
        <form class="d-cform"><input name="text" placeholder="Написать комментарий…" maxlength="500" aria-label="Комментарий"><button class="btn btn--primary" type="submit">Отправить</button></form></section>`
          : ""
      }
    </div>
    <footer class="modal__foot">
      ${
        canDelete(item)
          ? `<button type="button" class="btn btn--danger d-delete">Удалить</button>
        <span class="d-confirm" hidden>Удалить карточку навсегда?
          <button type="button" class="btn btn--danger d-delete-yes">Да, удалить</button>
          <button type="button" class="btn btn--ghost d-delete-no">Нет</button>
        </span>`
          : ""
      }
      <button type="button" class="btn btn--ghost d-close" data-close>Закрыть</button>
    </footer>`)

  source
    .get(id)
    .then(full => {
      if (!modal.isConnected) return
      $(".d-history", modal).innerHTML = historyHtml(full.history ?? []) || '<li class="muted">Записей нет</li>'
      if (source.comments) $(".d-comments", modal).innerHTML = (full.comments ?? []).map(commentHtml).join("")
    })
    .catch(error => {
      if (!modal.isConnected) return
      $(".d-history", modal).innerHTML = `<li class="muted">${escapeHtml(error.message)}</li>`
    })

  $(".d-move", modal)?.addEventListener("change", event => {
    let column = event.target.value
    if (!column) return
    moveItem(id, column).then(() => {
      closeModal()
      openDetailsModal(id)
    })
  })

  let deleteButton = $(".d-delete", modal)
  let confirmBox = $(".d-confirm", modal)

  deleteButton?.addEventListener("click", () => {
    deleteButton.hidden = true
    $(".d-close", modal).hidden = true
    confirmBox.hidden = false
  })
  $(".d-delete-no", modal)?.addEventListener("click", () => {
    confirmBox.hidden = true
    deleteButton.hidden = false
    $(".d-close", modal).hidden = false
  })
  $(".d-delete-yes", modal)?.addEventListener("click", event => {
    event.target.disabled = true
    source
      .remove(id)
      .then(() => {
        state.items = state.items.filter(entry => entry.id !== id)
        closeModal()
        render()
        showToast(`Карточка ${item.code} удалена`)
      })
      .catch(error => {
        event.target.disabled = false
        showToast(error.message)
      })
  })

  let range = $(".d-prog", modal)
  range?.addEventListener("input", () => {
    $(".d-prog-val", modal).textContent = `${range.value}%`
  })
  range?.addEventListener("change", () => {
    source
      .setProgress(id, +range.value)
      .then(updated => {
        Object.assign(item, updated)
        render()
      })
      .catch(error => showToast(error.message))
  })

  $(".d-cform", modal)?.addEventListener("submit", event => {
    event.preventDefault()
    let { text } = Object.fromEntries(new FormData(event.target))
    if (!text.trim()) return

    source
      .addComment(id, text.trim())
      .then(comment => {
        $(".d-comments", modal).insertAdjacentHTML("beforeend", commentHtml(comment))
        event.target.reset()
      })
      .catch(error => showToast(error.message))
  })

  $(".modal__head .icon-btn", modal).focus()
}

$("#f-dept").addEventListener("change", event => {
  state.filters.department = event.target.value
  loadItems()
})
$("#f-cat").addEventListener("change", event => {
  state.filters.category = event.target.value
  loadItems()
})
$("#f-period").addEventListener("change", event => {
  state.filters.period = event.target.value
  loadItems()
})
$("#f-mine").addEventListener("change", event => {
  state.filters.mine = event.target.checked
  render()
})

let searchTimer = null
$("#search").addEventListener("input", event => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    state.filters.search = event.target.value
    loadItems()
  }, 300)
})

$("#v-board").addEventListener("click", () => {
  state.view = "board"
  render()
})
$("#v-list").addEventListener("click", () => {
  state.view = "list"
  render()
})
$("#btn-new").addEventListener("click", openCreateModal)
$("#btn-logout").addEventListener("click", () => {
  clearSession()
  location.replace("login.html")
})

document.addEventListener("click", event => {
  if (event.target.closest("button[data-close]") || event.target.matches("[data-overlay]")) {
    closeModal()
    return
  }
  if (event.target.closest(".modal")) return

  if (event.target.closest('[data-action="add"]')) {
    openCreateModal()
    return
  }

  let row = event.target.closest(".card[data-id], tr[data-id]")
  if (row) openDetailsModal(row.dataset.id)
})

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("#modal-root").firstChild) closeModal()

  if ((event.key === "Enter" || event.key === " ") && event.target.matches(".card, tr[data-id]")) {
    event.preventDefault()
    openDetailsModal(event.target.dataset.id)
  }

  if (event.key !== "Tab" || !$("#modal-root").firstChild) return

  let focusable = [...$("#modal-root").querySelectorAll("button, input, select, textarea")].filter(
    element => !element.disabled && element.offsetParent
  )
  if (!focusable.length) return

  let first = focusable[0]
  let last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
})

document.addEventListener("dragstart", event => {
  let card = event.target.closest?.(".card")
  let item = card && state.items.find(entry => entry.id === card.dataset.id)

  if (!item || !canMove(item)) {
    event.preventDefault()
    return
  }

  state.dragId = item.id
  card.classList.add("is-drag")
  event.dataTransfer.effectAllowed = "move"
  event.dataTransfer.setData("text/plain", item.id)
})

document.addEventListener("dragend", () => {
  state.dragId = null
  document.querySelectorAll(".is-drag, .is-over").forEach(element => element.classList.remove("is-drag", "is-over"))
})

document.addEventListener("dragover", event => {
  let column = event.target.closest?.(".col")
  if (!column || !state.dragId) return

  event.preventDefault()
  document.querySelectorAll(".col.is-over").forEach(element => element !== column && element.classList.remove("is-over"))
  column.classList.add("is-over")
})

document.addEventListener("drop", event => {
  let column = event.target.closest?.(".col")
  if (!column || !state.dragId) return

  event.preventDefault()
  let id = state.dragId
  state.dragId = null
  document.querySelectorAll(".is-over").forEach(element => element.classList.remove("is-over"))
  moveItem(id, column.dataset.col)
})

source
  .init()
  .then(({ user, departments, categories }) => {
    state.user = user
    state.departments = departments
    state.categories = categories

    $("#user-avatar").textContent = getInitials(user.fullName)
    $("#user-name").textContent = user.fullName
    $("#user-role").textContent = user.roles.join(", ")
    $("#btn-new").hidden = !has(PERMISSIONS.create)
    $("#demo-badge").hidden = source.mode !== "demo"
    $("#role-hint").textContent = has(PERMISSIONS.manage)
      ? "Перетаскивайте карточки в соседний этап или откройте карточку, чтобы перенести её и посмотреть журнал статусов."
      : "Подавайте идеи и следите за статусом. Свою идею можно отправить на рассмотрение, перетащив её в колонку «На рассмотрении»."

    return loadItems()
  })
  .catch(error => {
    $("#view").innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`
    showToast(error.message)
  })
