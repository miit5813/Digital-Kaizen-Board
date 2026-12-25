// При запуске через Fastify интерфейс и API используют один адрес.
export const API_URL = location.port === '5173' ? 'http://localhost:3000' : location.origin
export const API_DELETE_ENABLED = false
