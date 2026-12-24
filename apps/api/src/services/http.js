export function check(condition, message, statusCode = 400) {
  if (!condition) throw Object.assign(new Error(message), { statusCode })
}

export const text = (maxLength = 100, minLength = 1) => ({
  type: 'string', minLength, maxLength,
})

export const object = (properties, required = []) => ({ type: 'object', properties, required })

export function route(app, tag, permission, schema = {}) {
  const onRequest = [app.authenticate]
  if (permission) onRequest.push(app.requirePermission(permission))
  return { onRequest, schema: { tags: [tag], security: [{ bearerAuth: [] }], ...schema } }
}

export function clean(value, label, min = 1) {
  check(typeof value === 'string' && value.trim().length >= min, 'Проверьте поле «' + label + '»')
  return value.trim()
}
