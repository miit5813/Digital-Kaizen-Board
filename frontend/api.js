import { API_DELETE_ENABLED, API_URL } from "./config.js"
import { clearSession } from "./session.js"

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

const request = (path, { method = "GET", body, token, blob = false } = {}) => {
  let headers = {}
  const file = body instanceof Blob
  if (body) headers["Content-Type"] = file ? "application/octet-stream" : "application/json"
  if (token) headers.Authorization = `Bearer ${token}`

  return fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: file ? body : body ? JSON.stringify(body) : undefined
  })
    .catch(() => {
      throw new ApiError(`Сервер недоступен (${API_URL}). Проверьте, что бэкенд запущен`, 0)
    })
    .then(response => {
      if (blob && response.ok) return response.blob()
      if (response.status === 204) return null

      return response
        .json()
        .catch(() => ({}))
        .then(data => {
          if (response.ok) return data
          throw new ApiError(data.message || `Ошибка сервера (${response.status})`, response.status)
        })
    })
}

export const login = (loginName, password) =>
  request("/auth/login", { method: "POST", body: { login: loginName, password } }).then(data => data.token)

export const createApiSource = token => {
  const call = (path, options) =>
    request(path, { ...options, token }).catch(error => {
      if (error.status !== 401) throw error
      clearSession()
      location.replace("login.html")
      throw error
    })

  const toQuery = filters => {
    let entries = Object.entries(filters).filter(([, value]) => value)
    return new URLSearchParams(entries).toString()
  }

  return {
    mode: "api",
    progress: false,
    comments: true,
    call,
    upload: (id, file) => call('/suggestions/' + id + '/attachments?filename=' + encodeURIComponent(file.name),
      { method: 'POST', body: file }),
    download: (id, file) => call('/suggestions/' + id + '/attachments/' + file.id, { blob: true })
      .then(blob => saveBlob(blob, file.filename)),
    report: (filters, format) => call('/reports/export?' + toQuery({ ...filters, format }), { blob: true })
      .then(blob => saveBlob(blob, 'kaizen.' + format)),
    dashboard: filters => call('/dashboard?' + toQuery(filters)),
    addComment: (id, text) => call('/suggestions/' + id + '/comments', { method: 'POST', body: { text } }),
    edit: (id, body) => call('/suggestions/' + id, { method: 'PUT', body }),
    deletable: API_DELETE_ENABLED,
    init: () =>
      Promise.all([call("/me"), call("/departments"), call("/categories"), call("/templates")]).then(
        ([user, departments, categories, templates]) => ({ user, departments, categories, templates })
      ),
    list: async filters => {
      const items = []
      for (let page = 1; ; page++) {
        const data = await call('/suggestions?' + toQuery({ ...filters, page, limit: 200 }))
        items.push(...data.items)
        if (!data.items.length || items.length >= data.total) return items
      }
    },
    get: id => call(`/suggestions/${id}`),
    create: data => call("/suggestions", { method: "POST", body: data }),
    move: (id, to, comment, revision) => call(`/suggestions/${id}/status`, { method: "PATCH", body: { to, comment, revision } }),
    remove: id => call(`/suggestions/${id}`, { method: "DELETE" })
  }
}

function saveBlob(blob, name) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
