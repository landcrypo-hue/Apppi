// Client-side encrypted vault. Nothing here ever leaves the device: documents are encrypted with
// AES-256-GCM using a key derived from the user's PIN (PBKDF2-SHA256, 250k iterations).
// Each record is bound to its id through GCM "additional data", so records cannot be swapped.

const ITERATIONS = 250_000
const VERIFIER_TEXT = "eservices-vault-v1"
export const AUTO_LOCK_MS = 120_000

export type DocKind = "id" | "passport" | "license" | "residence" | "tax" | "contract" | "other"
export const DOC_KINDS: DocKind[] = ["id", "passport", "license", "residence", "tax", "contract", "other"]

export interface DocMeta {
  title: string
  kind: DocKind
  mime: string
  size: number
  createdAt: string
}
export interface DocItem extends DocMeta {
  id: string
}

interface StoredDoc {
  id: string
  ivMeta: ArrayBuffer
  meta: ArrayBuffer
  ivData: ArrayBuffer
  data: ArrayBuffer
}

const enc = new TextEncoder()
const dec = new TextDecoder()

export function assertPin(pin: string) {
  if (!/^\d{6,12}$/.test(pin)) throw new Error("PIN_FORMAT")
}

function rand(n: number): Uint8Array {
  const a = new Uint8Array(n)
  crypto.getRandomValues(a)
  return a
}
function uuid(): string {
  return Array.from(rand(12), (b) => b.toString(16).padStart(2, "0")).join("")
}

// ---- tiny IndexedDB wrapper -------------------------------------------------
function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore("meta")
      req.result.createObjectStore("docs", { keyPath: "id" })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Storage unavailable"))
  })
}
function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const r = fn(t.objectStore(store))
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

// ---- brute-force guard (persisted, per vault) ---------------------------------
export class AttemptGuard {
  constructor(private key: string) {}
  private read(): { fails: number; until: number } {
    try {
      return JSON.parse(localStorage.getItem(this.key) || "") as { fails: number; until: number }
    } catch {
      return { fails: 0, until: 0 }
    }
  }
  remainingMs(): number {
    return Math.max(0, this.read().until - Date.now())
  }
  fail() {
    const s = this.read()
    const fails = s.fails + 1
    // 5 free attempts, then 30s, doubling each time, capped at 1h.
    const until = fails >= 5 ? Date.now() + Math.min(3_600_000, 30_000 * 2 ** (fails - 5)) : 0
    try {
      localStorage.setItem(this.key, JSON.stringify({ fails, until }))
    } catch {}
  }
  reset() {
    try {
      localStorage.removeItem(this.key)
    } catch {}
  }
}

export class Vault {
  private key: CryptoKey | null = null
  private db: IDBDatabase | null = null
  readonly guard: AttemptGuard
  constructor(private name: string) {
    this.guard = new AttemptGuard("vault-guard:" + name)
  }

  private async getDb() {
    if (!this.db) this.db = await openDb(this.name)
    return this.db
  }
  get unlocked() {
    return this.key !== null
  }

  async exists(): Promise<boolean> {
    const db = await this.getDb()
    return !!(await tx(db, "meta", "readonly", (s) => s.get("salt")))
  }

  private async derive(pin: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
    const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"])
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  }
  private async seal(key: CryptoKey, plain: BufferSource, aad: string) {
    const iv = rand(12)
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: enc.encode(aad) }, key, plain)
    return { iv: iv.buffer as ArrayBuffer, ct }
  }
  private open(key: CryptoKey, iv: ArrayBuffer, ct: ArrayBuffer, aad: string) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, ct)
  }

  async create(pin: string) {
    assertPin(pin)
    if (await this.exists()) throw new Error("EXISTS")
    const salt = rand(16)
    const key = await this.derive(pin, salt, ITERATIONS)
    const v = await this.seal(key, enc.encode(VERIFIER_TEXT), "verifier")
    const db = await this.getDb()
    await tx(db, "meta", "readwrite", (s) => s.put({ salt: salt.buffer, iterations: ITERATIONS, vIv: v.iv, vCt: v.ct }, "salt"))
    this.key = key
    this.guard.reset()
  }

  // Returns true when the PIN is right. Throws LOCKED:<seconds> while the guard is active.
  async unlock(pin: string): Promise<boolean> {
    const wait = this.guard.remainingMs()
    if (wait > 0) throw new Error("LOCKED:" + Math.ceil(wait / 1000))
    const db = await this.getDb()
    const m = (await tx(db, "meta", "readonly", (s) => s.get("salt"))) as any
    if (!m) throw new Error("NO_VAULT")
    const key = await this.derive(pin, new Uint8Array(m.salt), m.iterations)
    try {
      const out = dec.decode(await this.open(key, m.vIv, m.vCt, "verifier"))
      if (out !== VERIFIER_TEXT) throw new Error("bad")
    } catch {
      this.guard.fail()
      return false
    }
    this.key = key
    this.guard.reset()
    return true
  }

  lock() {
    this.key = null
  }

  private need(): CryptoKey {
    if (!this.key) throw new Error("LOCKED_VAULT")
    return this.key
  }

  async add(meta: Omit<DocMeta, "createdAt" | "size" | "mime"> & { mime: string }, bytes: ArrayBuffer): Promise<DocItem> {
    const key = this.need()
    const id = uuid()
    const full: DocMeta = { ...meta, size: bytes.byteLength, createdAt: new Date().toISOString() }
    const m = await this.seal(key, enc.encode(JSON.stringify(full)), id + ":meta")
    const d = await this.seal(key, bytes, id + ":data")
    const db = await this.getDb()
    const rec: StoredDoc = { id, ivMeta: m.iv, meta: m.ct, ivData: d.iv, data: d.ct }
    await tx(db, "docs", "readwrite", (s) => s.put(rec))
    return { id, ...full }
  }

  async list(): Promise<DocItem[]> {
    const key = this.need()
    const db = await this.getDb()
    const all = (await tx(db, "docs", "readonly", (s) => s.getAll())) as StoredDoc[]
    const out: DocItem[] = []
    for (const r of all) {
      try {
        const meta = JSON.parse(dec.decode(await this.open(key, r.ivMeta, r.meta, r.id + ":meta"))) as DocMeta
        out.push({ id: r.id, ...meta })
      } catch {
        // tampered or foreign record: skip it
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async read(id: string): Promise<ArrayBuffer> {
    const key = this.need()
    const db = await this.getDb()
    const r = (await tx(db, "docs", "readonly", (s) => s.get(id))) as StoredDoc | undefined
    if (!r) throw new Error("NOT_FOUND")
    return this.open(key, r.ivData, r.data, id + ":data")
  }

  async remove(id: string) {
    this.need()
    const db = await this.getDb()
    await tx(db, "docs", "readwrite", (s) => s.delete(id))
  }

  // Forgot PIN: the only recovery is erasing everything (encryption cannot be bypassed).
  async eraseAll() {
    this.key = null
    const db = await this.getDb()
    await tx(db, "docs", "readwrite", (s) => s.clear())
    await tx(db, "meta", "readwrite", (s) => s.clear())
    this.guard.reset()
  }
}

// ---- shared instance with auto-lock ------------------------------------------------
let instance: Vault | null = null
let instName = ""
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

export function getVault(userId: string): Vault {
  const name = "eservices-vault-" + userId
  if (!instance || instName !== name) {
    instance?.lock()
    instance = new Vault(name)
    instName = name
  }
  return instance
}
export function subscribeVault(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function notifyVaultChanged() {
  listeners.forEach((f) => f())
}
export function lockVault() {
  instance?.lock()
  if (timer) clearTimeout(timer)
  notifyVaultChanged()
}
export function touchVault() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(lockVault, AUTO_LOCK_MS)
}
