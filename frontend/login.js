import { login } from "./api.js"
import { getSession, saveSession } from "./session.js"

if (getSession()) location.replace("index.html")

const page = document.querySelector(".login-page")
const form = page.querySelector(".login__form")
const errorBox = page.querySelector(".login__error")
const notice = page.querySelector(".login__notice")
const submit = page.querySelector(".login__submit")
const submitText = submit.querySelector("span")

let busy = false

const showMessage = (box, text) => {
  box.textContent = text
  box.hidden = !text
}

const setBusy = value => {
  busy = value
  submit.disabled = value
  submitText.textContent = value ? "Входим…" : "Войти"
}

const actions = {
  "toggle-password": target => {
    let input = form.querySelector("[name=password]")
    let visible = input.type === "text"
    input.type = visible ? "password" : "text"
    target.setAttribute("aria-label", visible ? "Показать пароль" : "Скрыть пароль")
  },
  forgot: () => showMessage(notice, "Восстановление пароля выполняет администратор. Обратитесь в ИТ-поддержку."),
  support: () => showMessage(notice, "Напишите в ИТ-поддержку вашей компании, чтобы получить доступ.")
}

page.addEventListener("click", event => {
  let demo = event.target.closest("[data-demo]")

  if (demo) {
    saveSession({ mode: "demo", role: demo.dataset.demo })
    location.replace("index.html")
    return
  }

  let action = event.target.closest("[data-action]")
  if (!action) return

  event.preventDefault()
  showMessage(errorBox, "")
  actions[action.dataset.action]?.(action)
})

form.addEventListener("submit", event => {
  event.preventDefault()
  if (busy) return

  let { login: loginName, password, remember } = Object.fromEntries(new FormData(form))

  showMessage(errorBox, "")
  showMessage(notice, "")
  setBusy(true)

  login(loginName.trim(), password)
    .then(token => {
      saveSession({ mode: "api", token }, Boolean(remember))
      location.replace("index.html")
    })
    .catch(error => {
      showMessage(errorBox, error.status === 401 ? "Неверный логин или пароль" : error.message)
      setBusy(false)
    })
})
