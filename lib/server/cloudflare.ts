import { getCloudflareContext } from "@opennextjs/cloudflare"
import { ConfigError } from "@/lib/server/errors"

// Minimal D1 typings (avoids needing @cloudflare/workers-types)
export interface D1ResultLike<T = unknown> {
  results?: T[]
  success: boolean
}

export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike
  first<T = unknown>(): Promise<T | null>
  run(): Promise<D1ResultLike>
  all<T = unknown>(): Promise<D1ResultLike<T>>
}

export interface D1DatabaseLike {
  prepare(query: string): D1StatementLike
  batch(statements: D1StatementLike[]): Promise<D1ResultLike[]>
}

interface AppEnv {
  DB?: D1DatabaseLike
  PI_API_KEY?: string
}

function getEnv(): AppEnv {
  const { env } = getCloudflareContext()
  return env as unknown as AppEnv
}

export function getDb(): D1DatabaseLike {
  const db = getEnv().DB
  if (!db) {
    throw new ConfigError("D1 binding 'DB' is missing. Check d1_databases in wrangler.jsonc.")
  }
  return db
}

export function getPiApiKey(): string {
  const key = getEnv().PI_API_KEY || process.env.PI_API_KEY
  if (!key) {
    throw new ConfigError("PI_API_KEY secret is missing. Run: npx wrangler secret put PI_API_KEY")
  }
  return key
}
