import { escapeHtml as h, options } from './forms.js'

const button = (text, action, kind = 'ghost') =>
  `<button type="button" class="btn btn--${kind}" data-tool="${h(action)}">${h(text)}</button>`

const row = (title, description, action) =>
  `<div class="setting-row"><div><b>${h(title)}</b><small>${h(description)}</small></div>${action}</div>`

function sortable(container, add, initial, build) {
  const append = value => {
    const field = document.createElement('section')
    field.className = 'editor-row'
    field.innerHTML = `<div class="editor-header">
      <b></b>${button('Выше', 'up')}${button('Ниже', 'down')}${button('Убрать', 'remove')}
    </div>`
    build(field, value)
    field.querySelector('[data-tool=remove]').onclick = () => { field.remove(); order() }
    field.querySelector('[data-tool=up]').onclick = () => {
      if (field.previousElementSibling) container.insertBefore(field, field.previousElementSibling)
      order()
    }
    field.querySelector('[data-tool=down]').onclick = () => {
      if (field.nextElementSibling) container.insertBefore(field.nextElementSibling, field)
      order()
    }
    container.append(field)
    order()
    return field
  }
  function order() {
    Array.from(container.children).forEach((el, i) => {
      el.querySelector('b').textContent = '№ ' + (i + 1)
      el.querySelector('[data-tool=up]').disabled = i === 0
      el.querySelector('[data-tool=down]').disabled = i === container.children.length - 1
    })
  }
  initial.forEach(append)
  add.onclick = () => append({}).querySelector('input').focus()
  return () => Array.from(container.children, element => element.valueOfRow())
}

function fieldEditor(section, value) {
  const types = { TEXT: 'Текст', NUMBER: 'Число', DATE: 'Дата', BOOLEAN: 'Да / нет', SELECT: 'Список' }
  const key = value.key || 'field_' + Array.from(crypto.getRandomValues(new Uint32Array(3))).join('_')
  section.insertAdjacentHTML('beforeend', `
    <label>Подпись поля<input class="label" required maxlength="120" value="${h(value.label)}"></label>
    <label>Тип<select>${options(Object.entries(types).map(([id, name]) => ({ id, name })))}</select></label>
    <label class="inline"><input type="checkbox" ${value.required ? 'checked' : ''}> Обязательное поле</label>
    <label class="choices">Варианты ответа, по одному в строке<textarea rows="3">${h(value.options?.join('\n'))}</textarea></label>`)
  const type = section.querySelector('select')
  type.value = value.type ?? 'TEXT'
  type.onchange = () => { section.querySelector('.choices').hidden = type.value !== 'SELECT' }
  type.onchange()
  section.valueOfRow = () => ({
    key, label: section.querySelector('.label').value, type: type.value,
    required: section.querySelector('[type=checkbox]').checked,
    options: type.value === 'SELECT' ? section.querySelector('textarea').value.split('\n').map(s => s.trim()).filter(Boolean) : [],
  })
}

function stepEditor(section, value, directory) {
  section.insertAdjacentHTML('beforeend', `
    <label>Название этапа<input required maxlength="100" value="${h(value.name)}"></label>
    <label>Кто согласует<select class="role"><option value="">Конкретные сотрудники</option>${options(directory.roles)}</select></label>
    <div class="people">${directory.users.map(person => `
      <label class="inline"><input type="checkbox" value="${h(person.id)}"
      ${value.users?.some(u => u.id === person.id) ? 'checked' : ''}>${h(person.fullName)}</label>`).join('')}</div>`)
  const role = section.querySelector('.role')
  role.value = value.roleId ?? ''
  role.onchange = () => { section.querySelector('.people').hidden = Boolean(role.value) }
  role.onchange()
  section.valueOfRow = () => {
    const name = section.querySelector('input').value
    if (role.value) return { name, roleId: role.value }
    return { name, userIds: Array.from(section.querySelectorAll(':checked[type=checkbox]'), input => input.value) }
  }
}

export function mountPanels({ state, source, has, openModal, closeModal, showToast, openCard, buildQuery, loadItems }) {
  if (!source.call) return
  const tools = document.querySelector('#tools')
  const call = source.call
  const run = task => async () => {
    try { await task() } catch (error) { showToast(error.message) }
  }
  const open = (title, body, save) => {
    const modal = openModal(`<form class="settings">
      <header class="modal__head"><h2>${h(title)}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Закрыть">✕</button></header>
      <div class="modal__body">${body}</div>
      ${save ? `<footer class="modal__foot"><button type="button" class="btn btn--ghost" data-close>Отмена</button>
        <button class="btn btn--primary" type="submit">${h(save)}</button></footer>` : ''}
    </form>`)
    modal.querySelector('.icon-btn').focus()
    return modal.querySelector('form')
  }
  const onSave = (form, task) => {
    form.onsubmit = async event => {
      event.preventDefault()
      const submit = form.querySelector('[type=submit]')
      submit.disabled = true
      try { await task(Object.fromEntries(new FormData(form))) }
      catch (error) { showToast(error.message) }
      finally { submit.disabled = false }
    }
  }

  const templates = async () => {
    const list = await call('/templates?all=true')
    const form = open('Шаблоны заявок', button('+ Новый шаблон', 'new', 'primary') +
      list.map((item, i) => row(item.name, (item.isActive ? 'Доступен' : 'Скрыт') +
        ' · Полей ' + item.fields.length, button('Изменить', i))).join(''))
    form.querySelectorAll('[data-tool]').forEach(btn => {
      btn.onclick = () => editTemplate(list[btn.dataset.tool])
    })
  }

  function editTemplate(t = {}) {
    const form = open(t.id ? 'Изменить шаблон' : 'Новый шаблон', `
      <label>Название шаблона<input name="name" required minlength="2" maxlength="100" value="${h(t.name)}"></label>
      <label>Подсказка для автора<textarea name="description" rows="2" maxlength="600">${h(t.description)}</textarea></label>
      <label>Категория<select name="categoryId"><option value="">Выбирает автор</option>${options(state.categories)}</select></label>
      <label class="inline"><input name="active" type="checkbox" ${t.isActive !== false ? 'checked' : ''}>Показывать при создании</label>
      <div class="template-note">Базовые поля остаются в каждой заявке. Изменения касаются только новых заявок.</div>
      <div class="rows"></div>${button('+ Добавить поле', 'add')}`, 'Сохранить')
    form.elements.categoryId.value = t.categoryId ?? ''
    const values = sortable(form.querySelector('.rows'), form.querySelector('[data-tool=add]'), t.fields ?? [], fieldEditor)
    onSave(form, async data => {
      const body = {
        name: data.name, description: data.description, categoryId: data.categoryId || null,
        fields: values(), isActive: Boolean(data.active), revision: t.revision,
      }
      await call(t.id ? '/templates/' + t.id : '/templates', { method: t.id ? 'PUT' : 'POST', body })
      state.templates = await call('/templates')
      showToast('Шаблон сохранён')
      await templates()
    })
  }

  async function workflow() {
    const [versions, directory] = await Promise.all([call('/workflows'), call('/workflows/reviewers')])
    const current = versions[0]
    const form = open('Маршрут согласования', `
      <div class="template-note">${current ? 'Действует версия ' + current.version + '. ' : ''}
        На каждом этапе достаточно решения одного сотрудника. Новая версия действует при первой отправке заявки.
        Пустая цепочка разрешает решение любому эксперту с правом управления.</div>
      <label>Название маршрута<input name="name" required minlength="2" maxlength="100" value="${h(current?.name ?? 'Основной маршрут')}"></label>
      <div class="rows"></div>${button('+ Добавить этап', 'add')}
      ${versions.length ? `<details><summary>Предыдущие публикации</summary>${versions.map(v =>
        row('№ ' + v.version + ' · ' + v.name, v.steps.map(s => s.name).join(' → ') || 'Базовый процесс', '')).join('')}</details>` : ''}`,
      'Опубликовать версию')
    const steps = sortable(form.querySelector('.rows'), form.querySelector('[data-tool=add]'),
      current?.steps ?? [], (el, step) => stepEditor(el, step, directory))
    onSave(form, async data => {
      const result = await call('/workflows', { method: 'POST', body: { name: data.name, steps: steps() } })
      closeModal()
      showToast('Опубликована версия ' + result.version)
    })
  }

  const refresh = async () => {
    const data = await call('/notifications')
    const trigger = tools.querySelector('[data-tool=inbox]')
    trigger.textContent = 'Уведомления' + (data.unread ? ' · ' + data.unread : '')
    trigger.classList.toggle('has-unread', Boolean(data.unread))
    return data.items
  }

  async function inbox() {
    const list = await refresh()
    const form = open('Уведомления', list.length ? button('Прочитать все', 'all') +
      list.map((item, i) => row(item.message, new Date(item.createdAt).toLocaleString('ru-RU'),
        button('Открыть', i, item.readAt ? 'ghost' : 'primary'))).join('') :
      '<p class="empty">Пока нет уведомлений</p>')
    form.querySelectorAll('[data-tool]').forEach(btn => {
      btn.onclick = run(async () => {
        const item = list[btn.dataset.tool]
        await call('/notifications/' + (item?.id ?? 'all') + '/read', { method: 'PATCH' })
        if (!item) return inbox()
        await refresh()
        await openCard(item.suggestionId)
      })
    })
  }

  async function tokens(created) {
    const keys = await call('/me/tokens')
    const form = open('Мои API-токены', `
      ${created ? `<label>Скопируйте ключ сейчас. Повторно он не отображается<input readonly value="${h(created)}"></label>` : ''}
      <div class="template-note">Ключ даёт доступ с вашими правами. Не публикуйте его и не добавляйте в Git.</div>
      ${keys.map((k, i) => row(k.name, 'До ' + new Date(k.expiresAt).toLocaleDateString('ru-RU'), button('Отозвать', i))).join('')}
      <label>Для какой интеграции<input name="name" required maxlength="80"></label>
      <label>Срок в днях<input name="days" type="number" value="30" min="1" max="365" required></label>`, 'Создать токен')
    form.querySelectorAll('[data-tool]').forEach(btn => {
      btn.onclick = run(async () => {
        await call('/me/tokens/' + keys[btn.dataset.tool].id, { method: 'DELETE' })
        await tokens()
      })
    })
    onSave(form, async data => {
      const result = await call('/me/tokens', { method: 'POST', body: { name: data.name, days: Number(data.days) } })
      await tokens(result.token)
    })
  }

  async function roles() {
    const [list, permissions] = await Promise.all([call('/roles'), call('/permissions')])
    const form = open('Роли и права', `
      <label>Скопировать права из роли<select name="copy"><option value="">Выбрать вручную</option>${options(list)}</select></label>
      <label>Название новой роли<input name="name" required minlength="2"></label>
      <div class="people">${permissions.map(p => `<label class="inline"><input type="checkbox" name="permissions" value="${h(p)}">${h(p)}</label>`).join('')}</div>`, 'Добавить роль')
    form.elements.copy.onchange = () => {
      const role = list.find(r => r.id === form.elements.copy.value)
      form.querySelectorAll('[type=checkbox]').forEach(input => { input.checked = role?.permissions.includes(input.value) ?? false })
    }
    onSave(form, async data => {
      await call('/roles', { method: 'POST', body: { name: data.name, permissions: new FormData(form).getAll('permissions') } })
      closeModal()
      showToast('Роль создана')
    })
  }

  async function users() {
    const list = await call('/roles')
    const form = open('Новый сотрудник', `
      <label>ФИО<input name="fullName" minlength="2" required></label>
      <label>Логин<input name="login" minlength="3" required autocomplete="off"></label>
      <label>Пароль<input type="password" name="password" minlength="6" required autocomplete="new-password"></label>
      <label>Почта<input name="email" type="email"></label>
      <label>Должность<input name="position"></label>
      <b>Роли</b>${list.map(r => `<label class="inline"><input type="checkbox" name="roleIds" value="${h(r.id)}">${h(r.name)}</label>`).join('')}`, 'Создать')
    onSave(form, async data => {
      data.roleIds = new FormData(form).getAll('roleIds')
      if (!data.roleIds.length) return showToast('Выберите роли сотрудника')
      await call('/users', { method: 'POST', body: data })
      closeModal()
      showToast('Сотрудник добавлен')
    })
  }

  async function dictionaries() {
    const form = open('Справочники', `
      <label>Что добавить<select name="type"><option value="departments">Отдел</option><option value="categories">Категория</option></select></label>
      <label>Название<input name="name" required minlength="2"></label>`, 'Добавить')
    onSave(form, async data => {
      const path = '/' + data.type
      await call(path, { method: 'POST', body: { name: data.name } })
      state[data.type] = await call(path)
      closeModal()
      showToast('Справочник обновлён')
      await loadItems()
    })
  }

  const links = [
    ['inbox', 'Уведомления', inbox],
    ['templates', 'Шаблоны заявок', templates, 'dictionaries.manage'],
    ['workflow', 'Согласование', workflow, 'workflow.manage'],
    ['roles', 'Роли', roles, 'roles.manage'],
    ['dict', 'Справочники', dictionaries, 'dictionaries.manage'],
    ['tokens', 'API-токены', tokens],
    ['csv', 'Скачать CSV', () => source.report(buildQuery(), 'csv'), 'reports.view'],
    ['xlsx', 'Скачать Excel', () => source.report(buildQuery(), 'xlsx'), 'reports.view'],
  ]
  if (has('roles.manage') && has('users.manage')) links.splice(4, 0, ['users', 'Сотрудники', users])
  for (const [id, label, action, permission] of links) {
    if (permission && !has(permission)) continue
    tools.insertAdjacentHTML('beforeend', button(label, id))
    tools.lastElementChild.onclick = run(action)
  }
  tools.hidden = false
  run(refresh)()
  setInterval(() => { if (!document.hidden) refresh().catch(() => {}) }, 60000)
}
