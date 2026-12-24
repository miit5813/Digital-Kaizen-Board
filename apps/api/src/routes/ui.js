import { readFile } from 'node:fs/promises'

// Отдаём только статические ресурсы интерфейса. Файлы API, .env и .git недоступны.
export default async function uiRoutes(app) {
  const files = ['index.html', 'login.html', 'shared/templates.js',
    ...['api.js', 'config.js', 'demo.js', 'dict.js', 'frontend.js', 'login.css', 'login.js',
      'session.js', 'styles.css', 'forms.js', 'panels.js'].map(file => 'frontend/' + file)]
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
  for (const file of files) {
    const url = new URL('../../../../' + file, import.meta.url)
    app.get('/' + file, { schema: { hide: true } }, async (req, reply) =>
      reply.type(types[file.split('.').pop()] + '; charset=utf-8').send(await readFile(url)))
  }
  app.get('/', { schema: { hide: true } }, async (req, reply) => reply.redirect('/index.html'))
}
