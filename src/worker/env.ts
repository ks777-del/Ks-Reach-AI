import { config } from "dotenv";
// same precedence as Next.js: .env.local wins over .env
config({ path: [".env.local", ".env"], quiet: true });
