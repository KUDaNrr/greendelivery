// Warnings with reason, author and expiry. employees.warnings is kept by the database as the active count;
// screens count active warnings from the warnings table where the viewer can see it.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDate } from '../lib/calc'
import type { Employee, Warning } from '../lib/types'
import { ErrorBox, Field, Modal, useAction, useEmployees } from './ui'

export const isActiveWarning = (w: Warning, now = Date.now()) =>
  !w.removed_at && (!w.expires_at || new Date(w.expires_at).getTime() > now)

/** Active warnings per employee, and a counter that falls back to employees.warnings where the list is hidden */
export function useWarnings() {
  const { me, can } = useAuth()
  const { rows, loaded } = useTable('warnings')
  const now = Date.now()
  const active = new Map<string, Warning[]>()
  for (const w of rows) if (isActiveWarning(w, now)) active.set(w.employee_id, [...(active.get(w.employee_id) ?? []), w])
  const visible = (e: Employee) => loaded && (can('staff') || e.id === me?.id)
  const count = (e: Employee) => (visible(e) ? active.get(e.id)?.length ?? 0 : e.warnings)
  return { rows, active, count }
}

const TERMS: [number, string][] = [[0, 'Бессрочно (до снятия)'], [7, '7 дней'], [14, '14 дней'], [30, '30 дней']]

export function WarningsModal({ employee, canEdit, onClose }: { employee: Employee; canEdit: boolean; onClose: () => void }) {
  const { me } = useAuth()
  const { rows } = useWarnings()
  const { name } = useEmployees()
  const [reason, setReason] = useState('')
  const [term, setTerm] = useState(0)
  const [removing, setRemoving] = useState<string | null>(null)
  const [removeReason, setRemoveReason] = useState('')
  const [history, setHistory] = useState(false)
  const { busy, error, run } = useAction()
  const mine = rows.filter(w => w.employee_id === employee.id).sort((a, b) => b.issued_at.localeCompare(a.issued_at))
  const active = mine.filter(w => isActiveWarning(w))
  const past = mine.filter(w => !isActiveWarning(w))

  const issue = () => run(async () => {
    if (!reason.trim()) throw new Error('Напишите причину выговора')
    if (active.length >= 3) throw new Error('У сотрудника уже 3/3 выговора')
    await db.insert('warnings', {
      employee_id: employee.id, reason: reason.trim(), issued_by: me?.id ?? null, issued_at: new Date().toISOString(),
      expires_at: term ? new Date(Date.now() + term * 86400000).toISOString() : null, removed_at: null, remove_reason: '',
    })
    await log(me, 'warning', `${active.length + 1}/3: ${reason.trim()}`, employee.id)
    setReason('')
  })
  const remove = (w: Warning) => run(async () => {
    await db.update('warnings', w.id, { removed_at: new Date().toISOString(), removed_by: me?.id ?? null, remove_reason: removeReason.trim() })
    await log(me, 'warning_removed', `${w.reason}${removeReason.trim() ? ` (снят: ${removeReason.trim()})` : ''}`, employee.id)
    setRemoving(null); setRemoveReason('')
  })

  const item = (w: Warning, isActive: boolean) => (
    <div key={w.id} className="warn-item" style={isActive ? undefined : { opacity: .6 }}>
      <div className="row between">
        <b>{w.reason}</b>
        {isActive && canEdit && removing !== w.id && <button className="ghost small" onClick={() => setRemoving(w.id)}>Снять</button>}
      </div>
      <div className="muted small">
        {fmtDate(w.issued_at)}{w.issued_by ? `, выдал ${name(w.issued_by)}` : ''}
        {isActive && (w.expires_at ? ` · действует до ${fmtDate(w.expires_at)}` : ' · бессрочно')}
        {!isActive && (w.removed_at ? ` · снят ${fmtDate(w.removed_at)}${w.removed_by ? ` (${name(w.removed_by)})` : ''}${w.remove_reason ? `: ${w.remove_reason}` : ''}` : ' · истёк срок')}
      </div>
      {removing === w.id && (
        <div className="row mt" style={{ gap: 6 }}>
          <input className="grow" placeholder="За что снимаете (необязательно)" value={removeReason} onChange={e => setRemoveReason(e.target.value)} />
          <button className="primary" disabled={busy} onClick={() => remove(w)}>Снять выговор</button>
          <button className="ghost" onClick={() => setRemoving(null)}>Отмена</button>
        </div>
      )}
    </div>
  )

  return (
    <Modal title={`Выговоры: ${employee.nickname} (${active.length}/3)`} onClose={onClose}>
      <div className="stack">
        {active.length === 0 ? <div className="muted">Действующих выговоров нет 👍</div> : active.map(w => item(w, true))}
        {past.length > 0 && (
          <div>
            <button className="ghost small" onClick={() => setHistory(!history)}>{history ? 'Скрыть историю' : `История (${past.length})`}</button>
            {history && <div className="stack mt">{past.map(w => item(w, false))}</div>}
          </div>
        )}
        {canEdit && active.length < 3 && (
          <div className="card stack" style={{ padding: 12 }}>
            <b>Выдать выговор</b>
            <div className="form">
              <Field label="Причина" wide><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Например: рейс без путевого листа" /></Field>
              <Field label="Срок">
                <select value={term} onChange={e => setTerm(Number(e.target.value))}>
                  {TERMS.map(([d, t]) => <option key={d} value={d}>{t}</option>)}
                </select>
              </Field>
            </div>
            <div><button className="danger" disabled={busy} onClick={issue}>⚠️ Выдать выговор</button></div>
          </div>
        )}
        {canEdit && active.length >= 3 && <div className="note small">3/3 выговора: по правилам это увольнение.</div>}
        <ErrorBox error={error} />
      </div>
    </Modal>
  )
}

/** "My warnings" card for the main page: shown only when there is something active */
export function MyWarnings() {
  const { me } = useAuth()
  const { active } = useWarnings()
  const { name } = useEmployees()
  const list = me ? active.get(me.id) ?? [] : []
  if (!list.length) return null
  return (
    <div className="card" style={{ borderColor: 'rgba(255,107,107,.35)' }}>
      <h2>⚠️ Мои выговоры ({list.length}/3)</h2>
      <div className="stack" style={{ gap: 8 }}>
        {list.map(w => (
          <div key={w.id}>
            <b>{w.reason}</b>
            <div className="muted small">
              {fmtDate(w.issued_at)}{w.issued_by ? `, выдал ${name(w.issued_by)}` : ''}
              {w.expires_at ? ` · снимется ${fmtDate(w.expires_at)}` : ' · до снятия руководством'}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
