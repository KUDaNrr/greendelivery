import { useState, type ReactNode } from 'react'
import { useTable } from '../lib/store'
import type { Employee } from '../lib/types'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="row between" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={'field' + (wide ? ' wide' : '')}>{label}{children}</label>
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'pos' | 'neg' }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={'value ' + (tone ?? '')}>{value}</div>
    </div>
  )
}

/** Runs an async action, shows its error, disables while running. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn(); return true } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false } finally { setBusy(false) }
  }
  return { busy, error, run, setError }
}

export function ErrorBox({ error }: { error: string }) {
  return error ? <div className="error">{error}</div> : null
}

export function Avatar({ e }: { e?: Pick<Employee, 'avatar_url' | 'nickname'> | null }) {
  if (e?.avatar_url) return <img className="avatar" src={e.avatar_url} alt="" />
  return <span className="avatar">{e?.nickname?.[0] ?? '?'}</span>
}

/** Employee name helpers */
export function useEmployees() {
  const { rows } = useTable('employees')
  const byId = new Map(rows.map(e => [e.id, e]))
  return { employees: rows, name: (id: string | null | undefined) => (id ? byId.get(id)?.nickname ?? '—' : '—'), byId }
}

export function EmployeeSelect({ value, onChange, allowEmpty = true }: { value: string | null; onChange: (id: string | null) => void; allowEmpty?: boolean }) {
  const { employees } = useEmployees()
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value || null)}>
      {allowEmpty && <option value="">— не выбран —</option>}
      {employees.filter(e => e.status === 'active').sort((a, b) => a.nickname.localeCompare(b.nickname)).map(e => (
        <option key={e.id} value={e.id}>{e.nickname}</option>
      ))}
    </select>
  )
}

export function PeriodPicker({ value, onChange, periods }: { value: string; onChange: (p: string) => void; periods: string[] }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} style={{ width: 'auto' }}>
      {periods.map(p => <option key={p} value={p}>{p}</option>)}
    </select>
  )
}

/** Last n months as YYYY-MM, newest first */
export function lastPeriods(n = 12) {
  const out: string[] = []
  const d = new Date(); d.setDate(1)
  for (let i = 0; i < n; i++) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); d.setMonth(d.getMonth() - 1) }
  return out
}
