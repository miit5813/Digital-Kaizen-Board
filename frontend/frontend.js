import { editCard, escapeHtml, customHtml } from "./forms.js"
import { mountPanels } from "./panels.js"
import { createApiSource } from "./api.js"
import { createDemoSource } from "./demo.js"
import { clearSession, getSession } from "./session.js"
import { COLUMNS, COLUMN_TO_STATUS, PERMISSIONS, STATUS_LABELS, TRANSITIONS } from "./dict.js"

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
  { id: `q2-${year}`, label: `Q2 ${year}`, long: `Q2 ${year} (апрель–июнь)`, from: new Date(year, 3, 1), to: new Date(year, 6, 1) },
  { id: `q1-${year}`, label: `Q1 ${year}`, long: `Q1 ${year} (январь–март)`, from: new Date(year, 0, 1), to: new Date(year, 3, 1) },
  { id: `y-${year}`, label: `${year} год`, long: `${year} год`, from: new Date(year, 0, 1), to: new Date(year + 1, 0, 1) },
  { id: "all", label: "Все время", long: "Все время", from: null, to: null }
]

const state = {
  user: null,
  departments: [],
  categories: [],
  templates: [],
  dashboard: null,
  items: [],
  loading: true,
  view: "board",
  dragId: null,
  requestId: 0,
  filters: { department: "all", category: "all", period: "all", status: "", search: "", mine: false }
}

const $ = (selector, root = document) => root.querySelector(selector)

const icons = {
  document: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8 12 3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path d="m5 12 5 5 9-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="m3 17 6-6 4 4 8-8M15 7h6v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
}

const has = permission => Boolean(state.user?.permissions.includes(permission))
const columnOf = id => COLUMNS.find(column => column.id === id) ?? { title: "Отклонено", color: "red" }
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
const actionsOf = item => item.actions ?? (
  has(PERMISSIONS.manage) || (has(PERMISSIONS.create) && isOwn(item) && item.column === "new")
    ? TRANSITIONS[item.status] : []
)
const canMove = item => actionsOf(item).some(status => Object.values(COLUMN_TO_STATUS).includes(status))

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
    mine: state.filters.mine,
    status: state.filters.status,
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

  $("#f-status").innerHTML = optionList([["", "Все"], ...Object.entries(STATUS_LABELS)], state.filters.status)
  $("#f-dept").innerHTML = optionList([["all", "Все"], ...state.departments.map(item => [item.id, item.name])], state.filters.department)
  $("#f-cat").innerHTML = optionList([["all", "Все"], ...state.categories.map(item => [item.id, item.name])], state.filters.category)
  $("#f-period").innerHTML = optionList(periods.map(item => [item.id, item.label]), state.filters.period)
  $("#period-chip-text").textContent = `Период: ${periods.find(item => item.id === state.filters.period).long}`
}

const renderKpis = () => {
  let items = visibleItems()
  let total = state.dashboard?.total ?? items.length
  let inWork = state.dashboard?.inWork ?? items.filter(item => item.column === "progress").length
  let done = state.dashboard?.done ?? items.filter(item => item.column === "done").length
  let recent = state.dashboard?.recent ?? items.filter(item => daysAgo(item.createdAt) <= 30).length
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
  let color = escapeHtml(item.category?.color || "blue")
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
      ${item.status === 'REWORK' || item.status === 'CLOSED' ? `<b class="flag">${STATUS_LABELS[item.status]}</b>` : ''}
      ${item.review ? `<div class="card__id">Этап ${item.review.index} из ${item.review.total} · ${escapeHtml(item.review.name)}</div>` : ''}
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
    </div>
    ${items.some(s => s.status === 'REJECTED') ? `<details class="archive" ${state.filters.status === 'REJECTED' ? 'open' : ''}>
      <summary>Отклонённые предложения (${items.filter(s => s.status === 'REJECTED').length})</summary>
      <div class="archive-list">${items.filter(s => s.status === 'REJECTED').map(renderCard).join('')}</div>
    </details>` : ''}`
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
                <td><span class="tag tag--${escapeHtml(item.category?.color || "blue")}">${icons.check} ${escapeHtml(item.category?.name || "—")}</span></td>
                <td><span class="status status--${columnOf(item.column).color}"><i class="dot"></i>${escapeHtml(STATUS_LABELS[item.status])}</span></td>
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

  const query = buildQuery()
  return Promise.all([source.list(query), has("reports.view") ? source.dashboard(query) : null])
    .then(([items, dashboard]) => {
      if (requestId !== state.requestId) return
      state.items = items
      state.dashboard = dashboard
      state.loading = false
      render()
    })
    .catch(error => {
      if (requestId !== state.requestId) return
      state.dashboard = null
      state.items = []
      state.loading = false
      render()
      showToast(error.message)
    })
}

const changeStatus = async (item, to, comment) => {
  const updated = await source.move(item.id, to, comment, item.revision)
  await loadItems()
  showToast(`${updated.code} · ${STATUS_LABELS[updated.status]}${updated.review ? ' · ' + updated.review.name : ''}`)
}

const moveItem = async (id, column) => {
  const item = state.items.find(entry => entry.id === id)
  if (!item || item.column === column) return
  const to = COLUMN_TO_STATUS[column]
  if (!actionsOf(item).includes(to)) return showToast("Этот переход недоступен. Откройте карточку для выбора действия")
  try { await changeStatus(item, to) }
  catch (error) { showToast(error.message); await loadItems() }
}

let lastFocus = null

const openModal = html => {
  if (!$("#modal-root").firstChild) lastFocus = document.activeElement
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

const openCreateModal = item => editCard({
  state, source, openModal, closeModal, showToast,
  saved: async row => {
    await loadItems()
    await openDetailsModal(row.id)
  },
}, item)

const historyHtml = history =>
  history
    .map(entry => {
      let step = entry.fromStatus
        ? `${STATUS_LABELS[entry.fromStatus] || entry.fromStatus} → ${STATUS_LABELS[entry.toStatus] || entry.toStatus}`
        : `Создано · ${STATUS_LABELS[entry.toStatus] || entry.toStatus}`
      if (entry.stepName) step = entry.stepName + " · " + (entry.fromStatus === entry.toStatus ? "Согласовано" : step)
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

let detailsRequest = 0
const openDetailsModal = async id => {
  const request = ++detailsRequest
  let item
  try { item = await source.get(id) }
  catch (error) { showToast(error.message); return }
  if (request !== detailsRequest) return
  const color = escapeHtml(item.category?.color || "blue")
  const labels = {
    IN_REVIEW: "Отправить на рассмотрение", IN_PROGRESS: item.review ? "Согласовать этап" : "Взять в работу",
    REWORK: "Вернуть на доработку", REJECTED: "Отклонить", IMPLEMENTED: "Отметить внедрение", CLOSED: "Закрыть заявку",
  }
  const actions = actionsOf(item)
  const moveOptions = actions.map(to => `<option value="${to}">${labels[to]}</option>`).join("")
  const showMove = actions.length > 0
  const canEdit = isOwn(item) && has(PERMISSIONS.create) && item.column === "new"
  let showProgress = source.progress && has(PERMISSIONS.manage) && item.column === "progress"

  let modal = openModal(`
    <header class="modal__head">
      <div><div class="card__id">${escapeHtml(item.code)}</div><h2>${escapeHtml(item.title)}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Закрыть">✕</button>
    </header>
    <div class="modal__body">
      <div class="chips">
        <span class="tag tag--${color}">${icons.check} ${escapeHtml(item.category?.name || "Без категории")}</span>
        <span class="status status--${columnOf(item.column).color}"><i class="dot"></i>${escapeHtml(STATUS_LABELS[item.status])}</span>
      </div>
      <dl class="dl">
        ${customHtml(item)}
        <dt>Проблема</dt><dd>${escapeHtml(item.problem)}</dd>
        <dt>Решение</dt><dd>${escapeHtml(item.solution)}</dd>
        <dt>Ожидаемый эффект</dt><dd><b>${escapeHtml(item.effectValue || "—")}</b> ${escapeHtml(item.effectNote || "")}</dd>
        <dt>Автор</dt><dd>${escapeHtml(item.author.fullName)}${item.author.position ? `, ${escapeHtml(item.author.position)}` : ""}</dd>
        <dt>Отдел</dt><dd>${escapeHtml(item.department?.name || "—")}</dd>
        <dt>Подано</dt><dd>${formatDateFull(item.createdAt)}</dd>
      </dl>
      ${item.review ? `<div class="template-note"><b>Этап ${item.review.index} из ${item.review.total} · ${escapeHtml(item.review.name)}</b>
        <div>Согласует ${escapeHtml(item.review.reviewer)} · Версия ${item.review.version}</div></div>` : ''}
      ${canEdit ? '<button type="button" class="btn btn--ghost d-edit">Изменить заявку</button>' : ''}
      ${
        showMove || showProgress
          ? `<div class="ctl">
        ${showMove ? `<form class="d-decision">
          <label>Действие<select class="d-move">${moveOptions}</select></label>
          <label>Комментарий к решению<input name="note" maxlength="2000" placeholder="Например, что нужно доработать"></label>
          <button type="submit" class="btn btn--primary">Применить</button>
        </form>` : ""}
        ${showProgress ? `<label>Готовность: <b class="d-prog-val">${item.progress}%</b><input class="d-prog" type="range" min="0" max="100" step="1" value="${item.progress}"></label>` : ""}
      </div>`
          : ""
      }
      ${source.upload ? `<section class="files"><h3>Вложения</h3>
        ${item.attachments.map((file, i) => `<button type="button" class="file" data-file="${i}">↓ ${escapeHtml(file.filename)} · ${Math.ceil(file.size / 1024)} КБ</button>`).join('') || '<span class="muted">Нет файлов</span>'}
        ${has(PERMISSIONS.comment) || (isOwn(item) && has(PERMISSIONS.create)) ? '<label>Прикрепить файл до 10 МБ<input class="upload" type="file" accept=".jpg,.jpeg,.png,.pdf,.docx,.xlsx"></label>' : ''}
      </section>` : ''}
      <section class="history"><h3>Журнал статусов</h3><ul class="d-history"><li class="muted">Загрузка…</li></ul></section>
      ${
        source.comments
          ? `<section class="comments"><h3>Обсуждение</h3><ul class="d-comments"></ul>
        ${has(PERMISSIONS.comment) ? `<form class="d-cform"><input name="text" placeholder="Написать комментарий…" maxlength="2000" aria-label="Комментарий"><button class="btn btn--primary" type="submit">Отправить</button></form>` : ""}</section>`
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

  $(".d-history", modal).innerHTML = historyHtml(item.history ?? []) || '<li class="muted">Записей нет</li>'
  if (source.comments) $(".d-comments", modal).innerHTML = (item.comments ?? []).map(commentHtml).join("")
  $(".d-edit", modal)?.addEventListener("click", () => openCreateModal(item))
  $(".d-decision", modal)?.addEventListener("submit", async event => {
    event.preventDefault()
    const submit = $("button", event.target)
    submit.disabled = true
    try {
      await changeStatus(item, $(".d-move", modal).value, event.target.elements.note.value.trim())
      if (modal.isConnected) await openDetailsModal(id)
    } catch (error) {
      showToast(error.message)
      submit.disabled = false
      if (error.status === 409 && modal.isConnected) await openDetailsModal(id)
    }
  })
  modal.querySelectorAll("[data-file]").forEach(button => {
    button.onclick = () => source.download(id, item.attachments[button.dataset.file]).catch(error => showToast(error.message))
  })
  $(".upload", modal)?.addEventListener("change", async event => {
    const file = event.target.files[0]
    if (!file) return
    if (file.size > 10485760) return showToast("Максимальный размер файла 10 МБ")
    event.target.disabled = true
    try {
      await source.upload(id, file)
      if (modal.isConnected) await openDetailsModal(id)
    } catch (error) {
      showToast(error.message)
      event.target.disabled = false
    }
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
        Object.assign(state.items.find(s => s.id === id) ?? {}, updated)
        render()
      })
      .catch(error => showToast(error.message))
  })

  $(".d-cform", modal)?.addEventListener("submit", event => {
    event.preventDefault()
    let { text } = Object.fromEntries(new FormData(event.target))
    if (!text.trim()) return

    const button = $("button", event.target)
    if (button.disabled) return
    button.disabled = true
    source
      .addComment(id, text.trim())
      .then(comment => {
        $(".d-comments", modal).insertAdjacentHTML("beforeend", commentHtml(comment))
        event.target.reset()
      })
      .catch(error => showToast(error.message))
      .finally(() => { button.disabled = false })
  })

  $(".modal__head .icon-btn", modal).focus()
}

$("#f-status").addEventListener("change", event => {
  state.filters.status = event.target.value
  loadItems()
})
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
  loadItems()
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
$("#btn-new").addEventListener("click", () => openCreateModal())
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
  .then(({ user, departments, categories, templates }) => {
    state.user = user
    state.departments = departments
    state.categories = categories
    state.templates = templates
    mountPanels({ state, source, has, openModal, closeModal, showToast, openCard: openDetailsModal, buildQuery, loadItems })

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
