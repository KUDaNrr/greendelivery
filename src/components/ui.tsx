import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTable } from '../lib/store'
import { currentWeek, periodTitle } from '../lib/calc'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Portal: a parent card with backdrop-filter would otherwise trap the fixed overlay inside it
  return createPortal(
    <div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="row between" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={'field' + (wide ? ' wide' : '')}>{label}{children}</label>
}

type Tone = 'pos' | 'neg' | 'blue' | 'violet' | 'yellow'
export function Stat({ label, value, tone, icon }: { label: string; value: ReactNode; tone?: Tone; icon?: string }) {
  const colored = tone === 'pos' || tone === 'neg'
  return (
    <div className={'card stat ' + (tone ?? '')}>
      {icon && <div className="chip">{icon}</div>}
      <div style={{ minWidth: 0 }}>
        <div className="label">{label}</div>
        <div className={'value ' + (colored ? tone : '')}>{value}</div>
      </div>
    </div>
  )
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {children && <div className="row">{children}</div>}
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

/** Server and network errors come in English: show them in plain Russian (original text in the tooltip). */
export function humanError(m: string): string {
  if (!m || /[а-яё]/i.test(m)) return m
  const rules: [RegExp, string][] = [
    [/schema cache|could not find the function|function .* does not exist|relation .* does not exist|column .* does not exist/i, 'Эта функция ещё не включена на сервере. Сообщите руководству, скоро заработает.'],
    [/failed to fetch|networkerror|load failed|network request failed|fetch failed/i, 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'],
    [/invalid login credentials/i, 'Неверный ник или пароль'],
    [/already registered|already exists/i, 'Аккаунт с таким ником уже зарегистрирован'],
    [/password should be at least/i, 'Пароль слишком короткий (минимум 6 символов)'],
    [/should be different from the old/i, 'Новый пароль совпадает со старым'],
    [/jwt expired|refresh token|not authenticated|auth session missing/i, 'Сессия истекла. Выйдите и войдите заново.'],
    [/row-level security|permission denied|not allowed|unauthorized|forbidden/i, 'Недостаточно прав для этого действия.'],
    [/duplicate key|unique constraint/i, 'Такая запись уже есть.'],
    [/foreign key/i, 'Нельзя: с этой записью связаны другие данные.'],
    [/check constraint|invalid input syntax|out of range/i, 'Неверный формат данных. Проверьте, что всё заполнено правильно.'],
    [/rate limit|too many requests/i, 'Слишком много попыток. Подождите немного и попробуйте снова.'],
    [/timeout|timed out/i, 'Сервер долго не отвечает. Попробуйте ещё раз.'],
  ]
  for (const [re, ru] of rules) if (re.test(m)) return ru
  return 'Что-то пошло не так. Попробуйте ещё раз, а если не получится, сообщите руководству.'
}

export function ErrorBox({ error }: { error: string }) {
  if (!error) return null
  const ru = humanError(error)
  return <div className="error" title={ru !== error ? error : undefined}>{ru}</div>
}

export function Avatar({ e, lg }: { e?: { avatar_url?: string; nickname: string } | null; lg?: boolean }) {
  const cls = 'avatar' + (lg ? ' lg' : '')
  if (e?.avatar_url) return <img className={cls} src={e.avatar_url} alt="" />
  return <span className={cls}>{e?.nickname?.[0] ?? '?'}</span>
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
      {periods.map(p => <option key={p} value={p}>{p.length === 10 ? periodTitle(p) : p}</option>)}
    </select>
  )
}

/** Last n weeks (their Mondays), newest first: weekly payroll */
export function lastWeeks(n = 12) {
  const out: string[] = []
  const d = new Date(currentWeek() + 'T12:00:00')
  for (let i = 0; i < n; i++) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); d.setDate(d.getDate() - 7) }
  return out
}

/** Last n months as YYYY-MM, newest first */
export function lastPeriods(n = 12) {
  const out: string[] = []
  const d = new Date(); d.setDate(1)
  for (let i = 0; i < n; i++) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); d.setMonth(d.getMonth() - 1) }
  return out
}
