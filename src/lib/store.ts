// Shared live cache of tables. Every screen reads through useTable(), which
// loads once and refreshes on realtime changes (from any device).
import { useEffect, useSyncExternalStore } from 'react'
import { backend, type Row } from './backend'
import type { TableName } from './types'

interface Entry { rows: unknown[]; loaded: boolean; listeners: Set<() => void>; unsub?: () => void; timer?: number }
const cache = new Map<TableName, Entry>()

function entry(t: TableName): Entry {
  let e = cache.get(t)
  if (!e) { e = { rows: [], loaded: false, listeners: new Set() }; cache.set(t, e) }
  return e
}

async function load(t: TableName) {
  const e = entry(t)
  try {
    e.rows = await backend.list(t)
  } catch (err) {
    console.warn(`load ${t}`, err)
    e.rows = []
  }
  e.loaded = true
  e.listeners.forEach(l => l())
}

function ensure(t: TableName) {
  const e = entry(t)
  if (!e.unsub) {
    e.unsub = backend.subscribe(t, () => {
      clearTimeout(e.timer)
      e.timer = window.setTimeout(() => load(t), 150)
    })
    load(t)
  }
}

export function reloadAll() {
  cache.forEach((_, t) => load(t))
}

export function useTable<T extends TableName>(t: T): { rows: Row<T>[]; loaded: boolean } {
  useEffect(() => { ensure(t) }, [t])
  const e = entry(t)
  const rows = useSyncExternalStore(
    cb => { e.listeners.add(cb); return () => { e.listeners.delete(cb) } },
    () => e.rows,
  ) as Row<T>[]
  return { rows, loaded: e.loaded }
}

/** Write helpers: apply locally right away, realtime refresh follows. */
export const db = {
  async insert<T extends TableName>(t: T, row: Partial<Row<T>>) {
    const r = await backend.insert(t, row); await load(t); return r
  },
  async update<T extends TableName>(t: T, id: string | number, patch: Partial<Row<T>>) {
    const r = await backend.update(t, id, patch); await load(t); return r
  },
  /** Current cached rows (empty until some screen has loaded the table) */
  peek<T extends TableName>(t: T) { return entry(t).rows as Row<T>[] },
  async remove(t: TableName, id: string | number) {
    await backend.remove(t, id); await load(t)
  },
  /** Re-read a table now (after a server function changed it) */
  reload(t: TableName) { return load(t) },
}
