import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  JWT_SECRET: z.string().default('dev-secret'),
  AI_MODE: z.string().default('fake'),
  OPENAI_API_KEY: z.string().optional(),
  UPLOAD_DIR: z.string().default('/tmp/balcao/uploads'),
  TRIAGE_INTERVAL_MS: z.coerce.number().default(2000),
  // Origens aceitas pelo CORS, separadas por vírgula. scripts/up.sh define a do front desta cópia.
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
})

// Variável vazia (ex.: OPENAI_API_KEY=) vale como ausente, como era com `process.env.X || padrão`.
const present = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''))

export const env = schema.parse(present)
