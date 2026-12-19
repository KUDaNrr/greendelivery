// Data backend: Supabase (production) or localStorage (demo mode, no server needed).
// Both expose the same tiny API; all screens go through the store in store.ts.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { TableName, Tables } from './types'
import { seedBonusRules, seedCompany, seedEmployees, seedPositions, seedServices, seedTransactions, seedVehicleModels, seedVehicleTypes } from './seed'

export type Row<T extends TableName> = Tables[T]
type Change = () => void

export interface Backend {
  mode: 'supabase' | 'demo'
  list<T extends TableName>(t: T): Promise<Row<T>[]>
  insert<T extends TableName>(t: T, row: Partial<Row<T>>): Promise<Row<T>>
  update<T extends TableName>(t: T, id: string | number, patch: Partial<Row<T>>): Promise<Row<T>>
  remove(t: TableName, id: string | number): Promise<void>
  subscribe(t: TableName, cb: Change): () => void
}

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null = URL_ && KEY ? createClient(URL_, KEY) : null

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

class SupabaseBackend implements Backend {
  mode = 'supabase' as const
  private sb: SupabaseClient
  constructor(sb: SupabaseClient) { this.sb = sb }

  async list<T extends TableName>(t: T) {
    const { data, error } = await this.sb.from(t).select('*')
    raise(error)
    return (data ?? []) as Row<T>[]
  }
  async insert<T extends TableName>(t: T, row: Partial<Row<T>>) {
    const { data, error } = await this.sb.from(t).insert(row as never).select().single()
    raise(error)
    return data as Row<T>
  }
  async update<T extends TableName>(t: T, id: string | number, patch: Partial<Row<T>>) {
    const { data, error } = await this.sb.from(t).update(patch as never).eq('id', id).select().single()
    raise(error)
    return data as Row<T>
  }
  async remove(t: TableName, id: string | number) {
    const { error } = await this.sb.from(t).delete().eq('id', id)
    raise(error)
  }
  subscribe(t: TableName, cb: Change) {
    const ch = this.sb
      .channel(`rt-${t}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb())
      .subscribe()
    return () => { this.sb.removeChannel(ch) }
  }
}

// ── Demo mode: data lives in this browser; tabs stay in sync via BroadcastChannel ──
const LS = 'gd-demo-v3'
type DemoDb = { [K in TableName]: Row<K>[] } & { seq: number }

function freshDemo(): DemoDb {
  return {
    positions: structuredClone(seedPositions),
    employees: structuredClone(seedEmployees),
    company_info: [structuredClone(seedCompany)],
    services: structuredClone(seedServices),
    bonus_rules: structuredClone(seedBonusRules),
    waybills: [], transactions: structuredClone(seedTransactions), payrolls: [], shifts: [], absences: [], activity_log: [], clients: [], orders: [], reviews: [], game_online: [], announcements: [], warnings: [], quiz_results: [], signatures: [],
    vehicle_types: structuredClone(seedVehicleTypes), vehicle_models: structuredClone(seedVehicleModels), fleet: [],
    seq: 0,
  }
}

class DemoBackend implements Backend {
  mode = 'demo' as const
  private db: DemoDb
  private listeners = new Map<TableName, Set<Change>>()
  private bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LS) : null

  constructor() {
    const raw = localStorage.getItem(LS)
    this.db = raw ? { ...freshDemo(), ...JSON.parse(raw) } : freshDemo()
    this.bc?.addEventListener('message', (e: MessageEvent<TableName>) => {
      const r = localStorage.getItem(LS)
      this.db = r ? { ...freshDemo(), ...JSON.parse(r) } : freshDemo()
      this.emit(e.data, false)
    })
  }
  private save(t: TableName) {
    localStorage.setItem(LS, JSON.stringify(this.db))
    this.emit(t, true)
  }
  private emit(t: TableName, broadcast: boolean) {
    this.listeners.get(t)?.forEach(cb => cb())
    if (broadcast) this.bc?.postMessage(t)
  }
  reset() { this.db = freshDemo(); localStorage.removeItem(LS) }

  async list<T extends TableName>(t: T) { return structuredClone(this.db[t]) as Row<T>[] }
  async insert<T extends TableName>(t: T, row: Partial<Row<T>>) {
    const now = new Date().toISOString()
    const full = { id: crypto.randomUUID(), created_at: now, ...row } as Record<string, unknown>
    if ((t === 'waybills' || t === 'orders') && full.number == null) full.number = ++this.db.seq
    if (t === 'activity_log' && !full.at) full.at = now
    ;(this.db[t] as unknown[]).push(full)
    this.save(t)
    return structuredClone(full) as unknown as Row<T>
  }
  async update<T extends TableName>(t: T, id: string | number, patch: Partial<Row<T>>) {
    const rows = this.db[t] as unknown as { id: string | number }[]
    const i = rows.findIndex(r => r.id === id)
    if (i < 0) throw new Error('Запись не найдена')
    rows[i] = { ...rows[i], ...patch }
    this.save(t)
    return structuredClone(rows[i]) as unknown as Row<T>
  }
  async remove(t: TableName, id: string | number) {
    const rows = this.db[t] as unknown as { id: string | number }[]
    ;(this.db as Record<string, unknown>)[t] = rows.filter(r => r.id !== id)
    this.save(t)
  }
  subscribe(t: TableName, cb: Change) {
    if (!this.listeners.has(t)) this.listeners.set(t, new Set())
    this.listeners.get(t)!.add(cb)
    return () => { this.listeners.get(t)!.delete(cb) }
  }
}

export const backend: Backend = supabase ? new SupabaseBackend(supabase) : new DemoBackend()

export function resetDemo() {
  if (backend instanceof DemoBackend) { backend.reset(); location.reload() }
}
