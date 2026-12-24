import templatesRoutes from "./routes/templates.js"
import workflowsRoutes from "./routes/workflows.js"
import discussionRoutes from "./routes/discussion.js"
import reportsRoutes from "./routes/reports.js"
import tokensRoutes from "./routes/tokens.js"
import uiRoutes from "./routes/ui.js"
import Fastify from "fastify"
import swagger from "@fastify/swagger"
import swaggerUi from "@fastify/swagger-ui"
import jwt from "@fastify/jwt"
import authPlugin from "./plugins/auth.js"
import authRoutes from "./routes/auth.js"
import meRoutes from "./routes/me.js"
import rolesRoutes from "./routes/roles.js"
import usersRoutes from "./routes/users.js"
import suggestionsRoutes from "./routes/suggestions.js"
import dictionariesRoutes from "./routes/dictionaries.js"
import cors from "@fastify/cors"

export async function BuildApp({ logger = true } = {}) {
  const app = Fastify({ logger })
  app.setErrorHandler((error, request, reply) => {
    if (error.code === 'P2002') return reply.code(409).send({ message: 'Такое значение уже используется' })
    if (error.code === 'P2025') return reply.code(409).send({ message: 'Запись изменилась или удалена. Обновите страницу' })
    if (error.code === 'P2003') return reply.code(400).send({ message: 'Проверьте связанные записи' })
    if (error.statusCode && error.statusCode < 500) {
      const message = error.statusCode === 413 ? 'Превышен допустимый размер данных' : error.message
      return reply.code(error.statusCode).send({ message })
    }
    request.log.error(error)
    return reply.code(500).send({ message: 'Внутренняя ошибка сервера' })
  })

  await app.register(swagger, {
    transform({ schema, url }) {
      // Для OpenAPI файл описывается как binary. Сам запрос Fastify получает как Buffer.
      if (schema?.consumes?.includes("application/octet-stream")) {
        return { url, schema: { ...schema, body: { type: "string", format: "binary" } } }
      }
      return { schema, url }
    },
    openapi: {
      info: { title: "Kaizen API", version: "0.2.0" },
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT или персональный API-токен" },
        },
      },
    },
  })
  await app.register(swaggerUi, { routePrefix: "/docs" })

  await app.register(cors, {
    origin: (process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173").split(","),
    methods: ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  })
  await app.register(jwt, { secret: process.env.JWT_SECRET })
  await app.register(authPlugin)

  await app.register(authRoutes)
  await app.register(meRoutes)
  await app.register(rolesRoutes)
  await app.register(usersRoutes)
  await app.register(dictionariesRoutes)
  await app.register(suggestionsRoutes)

  await app.register(templatesRoutes)
  await app.register(workflowsRoutes)
  await app.register(discussionRoutes)
  await app.register(reportsRoutes)
  await app.register(tokensRoutes)
  await app.register(uiRoutes)

  app.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        response: {
          200: { type: "object", properties: { status: { type: "string" } } },
        },
      },
    },
    async () => ({ status: "ok" })
  )

  return app
}
