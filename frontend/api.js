import { API_DELETE_ENABLED, API_URL } from "./config.js"
import { clearSession } from "./session.js"

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

const request = (path, { method = "GET", body, token } = {}) => {
  let headers = {}
  if (body) headers["Content-Type"] = "application/json"
  if (token) headers.Authorization = `Bearer ${token}`

  return fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  })
    .catch(() => {
      throw new ApiError(`Сервер недоступен (${API_URL}). Проверьте, что бэкенд запущен`, 0)
    })
    .then(response => {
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
    comments: false,
    deletable: API_DELETE_ENABLED,
    init: () =>
      Promise.all([call("/me"), call("/departments"), call("/categories")]).then(
        ([user, departments, categories]) => ({ user, departments, categories })
      ),
    list: filters => call(`/suggestions?${toQuery({ ...filters, limit: 200 })}`).then(data => data.items),
    get: id => call(`/suggestions/${id}`),
    create: data => call("/suggestions", { method: "POST", body: data }),
    move: (id, to, comment) => call(`/suggestions/${id}/status`, { method: "PATCH", body: { to, comment } }),
    remove: id => call(`/suggestions/${id}`, { method: "DELETE" })
  }
}
