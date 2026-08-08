import dotenv from 'dotenv'

// The repository uses the root .env; standalone server bundles use .env beside dist/.
dotenv.config({ path: new URL('../../.env', import.meta.url) })
dotenv.config({ path: new URL('../.env', import.meta.url) })

function env(name: string) {
  return String(process.env[name] || '').trim()
}

function requiredEnv(name: string) {
  const value = env(name)
  if (!value) throw new Error(`${name} is required. Copy .env.example to .env and set it.`)
  return value
}

function integerEnv(name: string, min: number, max: number) {
  const value = Number(requiredEnv(name))
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`)
  }
  return value
}

function databaseUrl() {
  const explicitUrl = env('DATABASE_URL')
  if (explicitUrl) return explicitUrl

  const user = encodeURIComponent(requiredEnv('MYSQL_USER'))
  const password = encodeURIComponent(requiredEnv('MYSQL_PASSWORD'))
  const host = requiredEnv('MYSQL_HOST')
  const port = integerEnv('MYSQL_PORT', 1, 65535)
  const database = encodeURIComponent(requiredEnv('MYSQL_DATABASE'))
  return `mysql://${user}:${password}@${host}:${port}/${database}`
}

const jwtSecret = requiredEnv('JWT_SECRET')
if (jwtSecret.length < 32 || /^(replace|change|example|your)[-_]/i.test(jwtSecret)) {
  throw new Error('JWT_SECRET must be replaced with at least 32 random characters.')
}

export const serverConfig = {
  host: requiredEnv('SERVER_HOST'),
  port: integerEnv('SERVER_PORT', 1, 65535),
  databaseUrl: databaseUrl(),
  jwtSecret,
  bannedWords: env('BANNED_WORDS'),
}

export function llmConfig() {
  return {
    baseUrl: (env('LLM_BASE_URL') || env('OPENAI_BASE_URL')).replace(/\/$/, ''),
    apiKey: env('LLM_API_KEY') || env('OPENAI_API_KEY'),
    model: env('LLM_MODEL') || env('LLM_MODEL_NAME'),
    timeoutMs: integerEnv('LLM_TIMEOUT_MS', 5000, 300_000),
  }
}

export const executorConfig = {
  image: requiredEnv('EXECUTOR_IMAGE'),
  projectImage: requiredEnv('PROJECT_EXECUTOR_IMAGE'),
  timeoutMs: integerEnv('EXECUTOR_TIMEOUT_MS', 1000, 600_000),
}
