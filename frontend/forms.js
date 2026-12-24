export const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]))

const h = escapeHtml
export const options = items => items.map(item =>
  `<option value="${h(item.id)}">${h(item.name)}</option>`).join('')

export function customHtml(item) {
  if (!item.template) return ''
  return `<dt>Шаблон</dt><dd>${h(item.template.name)}</dd>` + item.template.fields.map(field => {
    const value = item.customValues?.[field.key]
    const formatted = typeof value === 'boolean' ? (value ? 'Да' : 'Нет') : value ?? '—'
    return `<dt>${h(field.label)}</dt><dd>${h(formatted)}</dd>`
  }).join('')
}

function input(field) {
  const attrs = `data-key="${h(field.key)}" ${field.required ? 'required' : ''}`
  const label = h(field.label) + (field.required ? ' *' : '')
  if (['SELECT', 'BOOLEAN'].includes(field.type)) {
    const list = field.type === 'BOOLEAN'
      ? [{ id: 'true', name: 'Да' }, { id: 'false', name: 'Нет' }]
      : field.options.map(name => ({ id: name, name }))
    return `<label>${label}<select ${attrs}><option value="">Выберите…</option>${options(list)}</select></label>`
  }
  const type = { TEXT: 'text', NUMBER: 'number', DATE: 'date' }[field.type]
  return `<label>${label}<input type="${type}" ${attrs} maxlength="2000" ${type === 'number' ? 'step="any"' : ''}></label>`
}

export function editCard({ state, source, openModal, closeModal, showToast, saved }, item) {
  const editing = Boolean(item)
  const list = editing ? (item.template ? [item.template] : []) : state.templates
  const modal = openModal(`
    <form class="create-form">
      <header class="modal__head">
        <h2>${editing ? 'Изменить ' + h(item.code) : 'Новое предложение'}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Закрыть">✕</button>
      </header>
      <div class="modal__body grid2">
        <label class="span2">Шаблон заявки
          <select name="templateId" ${editing ? 'disabled' : ''}>
            <option value="">Свободная форма</option>${options(list)}
          </select>
        </label>
        <div class="span2 template-note" hidden></div>
        <label class="span2">Название идеи *<input name="title" minlength="3" maxlength="140" required placeholder="Что улучшаем?"></label>
        <label>Категория *<select name="categoryId" required>${options(state.categories)}</select></label>
        <label>Отдел *<select name="departmentId" required>${options(state.departments)}</select></label>
        <div class="extra-fields"></div>
        <label class="span2">Текущая проблема *<textarea name="problem" minlength="3" maxlength="10000" rows="3" required placeholder="Что сейчас не так?"></textarea></label>
        <label class="span2">Предлагаемое решение *<textarea name="solution" minlength="3" maxlength="10000" rows="3" required placeholder="Что предлагаете сделать?"></textarea></label>
        <label>Ожидаемый эффект *<input name="effectValue" maxlength="300" required placeholder="−15 минут"></label>
        <label>Пояснение к эффекту<input name="effectNote" maxlength="2000" placeholder="за смену"></label>
        ${source.upload && !editing ? '<label class="span2">Вложения до 10 МБ каждое<input type="file" multiple accept=".jpg,.jpeg,.png,.pdf,.docx,.xlsx"></label>' : ''}
      </div>
      <footer class="modal__foot">
        <button type="button" class="btn btn--ghost" data-close>Отмена</button>
        <button class="btn btn--primary" type="submit">${editing ? 'Сохранить' : 'Создать черновик'}</button>
      </footer>
    </form>`)
  const form = modal.querySelector('form')
  const fields = form.elements
  const submit = form.querySelector('[type=submit]')
  const note = form.querySelector('.template-note')
  let template
  const draw = () => {
    template = list.find(t => t.id === fields.templateId.value)
    if (template?.categoryId) fields.categoryId.value = template.categoryId
    fields.categoryId.disabled = Boolean(template?.categoryId)
    note.hidden = !template?.description
    note.textContent = template?.description ?? ''
    form.querySelector('.extra-fields').innerHTML = (template?.fields ?? []).map(input).join('')
    form.querySelectorAll('[data-key]').forEach(control => {
      control.value = item?.customValues?.[control.dataset.key] ?? ''
    })
  }
  if (editing) {
    for (const key of ['title', 'problem', 'solution', 'effectValue', 'effectNote']) {
      fields[key].value = item[key] ?? ''
    }
    fields.templateId.value = item.template?.id ?? ''
    fields.departmentId.value = item.department?.id ?? ''
    fields.categoryId.value = item.category?.id ?? ''
  }
  fields.templateId.onchange = draw
  draw()
  form.onsubmit = async event => {
    event.preventDefault()
    const files = Array.from(form.querySelector('[type=file]')?.files ?? [])
    if (files.some(file => !file.size || file.size > 10485760)) return showToast('Проверьте размер файлов. Максимум 10 МБ на файл')
    const payload = { categoryId: fields.categoryId.value, departmentId: fields.departmentId.value, customValues: {} }
    for (const key of ['title', 'problem', 'solution', 'effectValue', 'effectNote']) {
      payload[key] = fields[key].value.trim()
    }
    if (template) {
      payload.templateId = template.id
      payload.templateRevision = template.revision
      const inputs = form.querySelectorAll('[data-key]')
      template.fields.forEach((field, i) => {
        const value = inputs[i].value.trim()
        if (value !== '') payload.customValues[field.key] =
          field.type === 'BOOLEAN' ? value === 'true' : field.type === 'NUMBER' ? Number(value) : value
      })
    }
    if (editing) payload.revision = item.revision
    submit.disabled = true
    try {
      const row = editing ? await source.edit(item.id, payload) : await source.create(payload)
      for (const file of files) {
        try { await source.upload(row.id, file) }
        catch (error) { showToast(file.name + ' не прикреплён. ' + error.message) }
      }
      if (modal.isConnected) closeModal()
      showToast(row.code + (editing ? ' сохранено' : ' создано'))
      await saved(row)
    } catch (error) {
      submit.disabled = false
      showToast(error.message)
    }
  }
  if (editing) fields.title.focus()
  else fields.templateId.focus()
}
