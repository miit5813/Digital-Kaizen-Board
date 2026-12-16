const KEY = "kaizen.session"
const stores = [sessionStorage, localStorage]

export const clearSession = () => {
  stores.forEach(store => {
    try {
      store.removeItem(KEY)
    } catch {
      return
    }
  })
}

export const getSession = () => {
  let raw = null

  stores.some(store => {
    try {
      raw = store.getItem(KEY)
    } catch {
      raw = null
    }
    return raw
  })

  if (!raw) return null

  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export const saveSession = (session, remember = false) => {
  clearSession()
  let store = remember ? localStorage : sessionStorage
  store.setItem(KEY, JSON.stringify(session))
}
