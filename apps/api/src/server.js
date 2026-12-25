import { BuildApp } from "./app.js";
import 'dotenv/config'

const app = await BuildApp()
const port = Number(process.env.PORT) || 3000

try {
    await app.listen({ port , host: process.env.HOST || '127.0.0.1'})
} catch (err) {
    app.log.error(err)
    process.exit(1)
}
