import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { actionTitle, log } from '../lib/actions'
import { driversOf, currentPeriod, fmtDate, fmtDateTime, localDay, money, periodOf, shiftHours, today } from '../lib/calc'
import type { Absence } from '../lib/types'
import GameOnline from './GameOnline'
import { EmployeeSelect, ErrorBox, Field, Modal, PeriodPicker, lastPeriods, useAction, useEmployees } from '../components/ui'

const absenceTitle: Record<Absence['kind'], string> = { excused: 'Уважительная', unexcused: 'Прогул', vacation: 'Отпуск' }

export default function Stats() {
  const { can } = useAuth()
  const [period, setPeriod] = useState(currentPeriod())
  const [tab, setTab] = useState<'people' | 'online' | 'absences' | 'log'>('people')
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>Статистика персонала</h1>
        <PeriodPicker value={period} onChange={setPeriod} periods={lastPeriods()} />
      </div>
      <div className="tabs">
        <button className={tab === 'people' ? 'on' : ''} onClick={() => setTab('people')}>По сотрудникам</button>
        <button className={tab === 'online' ? 'on' : ''} onClick={() => setTab('online')}>🎮 Онлайн в игре</button>
        <button className={tab === 'absences' ? 'on' : ''} onClick={() => setTab('absences')}>Отсутствия</button>
        <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Журнал действий</button>
      </div>
      {tab === 'people' && <People period={period} />}
      {tab === 'online' && <GameOnline />}
      {tab === 'absences' && <Absences period={period} canEdit={can('attendance')} />}
      {tab === 'log' && <Log period={period} />}
    </div>
  )
}

function People({ period }: { period: string }) {
  const { rows: shifts } = useTable('shifts')
  const { rows: waybills } = useTable('waybills')
  const { rows: absences } = useTable('absences')
  const { rows: positions } = useTable('positions')
  const { employees } = useEmployees()

  const inP = (s: string | null) => !!s && periodOf(localDay(s)) === period
  const rows = employees.filter(e => e.status === 'active').map(e => {
    const sh = shifts.filter(s => s.employee_id === e.id && inP(s.started_at))
    const wb = waybills.filter(w => driversOf(w).includes(e.id) && w.status === 'approved' && inP(w.approved_at))
    const ab = absences.filter(a => a.employee_id === e.id && periodOf(a.date) === period)
    const days = new Set(sh.map(s => localDay(s.started_at))).size
    return {
      e, pos: positions.find(p => p.id === e.position_id)?.name ?? '—',
      shifts: sh.length, days, hours: sh.reduce((a, s) => a + shiftHours(s), 0),
      trips: wb.length, km: wb.reduce((a, w) => a + Number(w.distance_km), 0),
      revenue: wb.reduce((a, w) => a + w.price, 0), bonus: wb.reduce((a, w) => a + w.bonus, 0),
      absences: ab.filter(a => a.kind === 'unexcused').length, excused: ab.filter(a => a.kind !== 'unexcused').length,
      last: sh.map(s => s.started_at).sort().at(-1) ?? null,
    }
  }).sort((a, b) => b.hours - a.hours || b.trips - a.trips)
  const maxH = Math.max(1, ...rows.map(r => r.hours))

  return (
    <div className="card table-wrap" style={{ padding: 0 }}>
      <table>
        <thead><tr><th>Сотрудник</th><th>Дней</th><th>Часов</th><th></th><th>Рейсов</th><th>Км</th><th>Выручка</th><th>Премии</th><th>Прогулы</th><th>Уваж.</th><th>Был на смене</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.e.id} style={r.days === 0 ? { opacity: .6 } : undefined}>
              <td><b>{r.e.nickname}</b><div className="muted small">{r.pos}</div></td>
              <td>{r.days}</td>
              <td>{r.hours.toFixed(1)}</td>
              <td style={{ width: 120 }}><div className="bar"><div style={{ width: `${(r.hours / maxH) * 100}%` }} /></div></td>
              <td>{r.trips}</td>
              <td>{Math.round(r.km)}</td>
              <td className="nowrap">{money(r.revenue)}</td>
              <td className="nowrap pos">{money(r.bonus)}</td>
              <td className={r.absences ? 'neg' : 'muted'}>{r.absences}</td>
              <td className="muted">{r.excused}</td>
              <td className="nowrap muted">{fmtDateTime(r.last)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Absences({ period, canEdit }: { period: string; canEdit: boolean }) {
  const { me } = useAuth()
  const { rows: absences } = useTable('absences')
  const { name } = useEmployees()
  const [form, setForm] = useState<Partial<Absence> | null>(null)
  const { busy, error, run } = useAction()
  const list = absences.filter(a => periodOf(a.date) === period).sort((a, b) => b.date.localeCompare(a.date))

  const save = () => run(async () => {
    if (!form?.employee_id) throw new Error('Выберите сотрудника')
    await db.insert('absences', { employee_id: form.employee_id, date: form.date ?? today(), kind: form.kind ?? 'unexcused', reason: form.reason ?? '', created_by: me?.id })
    await log(me, 'absence', absenceTitle[form.kind ?? 'unexcused'], form.employee_id)
    setForm(null)
  })

  return (
    <div className="stack">
      {canEdit && <div><button className="primary" onClick={() => setForm({ date: today(), kind: 'unexcused' })}>+ Отметить отсутствие</button></div>}
      <ErrorBox error={error} />
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Дата</th><th>Сотрудник</th><th>Тип</th><th>Причина</th><th>Отметил</th>{canEdit && <th></th>}</tr></thead>
          <tbody>
            {list.map(a => (
              <tr key={a.id}>
                <td>{fmtDate(a.date)}</td>
                <td><b>{name(a.employee_id)}</b></td>
                <td><span className={'badge ' + (a.kind === 'unexcused' ? 'red' : a.kind === 'vacation' ? 'blue' : 'yellow')}>{absenceTitle[a.kind]}</span></td>
                <td>{a.reason || '—'}</td>
                <td className="muted">{name(a.created_by)}</td>
                {canEdit && <td className="right"><button className="ghost" onClick={() => run(() => db.remove('absences', a.id))}>Удалить</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">Отсутствий за месяц нет</div>}
      </div>
      {form && (
        <Modal title="Отсутствие" onClose={() => setForm(null)}>
          <div className="form">
            <Field label="Сотрудник"><EmployeeSelect value={form.employee_id ?? null} onChange={v => setForm({ ...form, employee_id: v ?? undefined })} /></Field>
            <Field label="Дата"><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Тип">
              <select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as Absence['kind'] })}>
                {Object.entries(absenceTitle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Причина" wide><input value={form.reason ?? ''} onChange={e => setForm({ ...form, reason: e.target.value })} /></Field>
          </div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}>
            <button onClick={() => setForm(null)}>Отмена</button>
            <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Log({ period }: { period: string }) {
  const { rows } = useTable('activity_log')
  const { name } = useEmployees()
  const [who, setWho] = useState<string | null>(null)
  const list = rows.filter(l => periodOf(localDay(l.at)) === period)
    .filter(l => !who || l.actor_id === who || l.employee_id === who)
    .sort((a, b) => b.at.localeCompare(a.at))
  return (
    <div className="stack">
      <div style={{ maxWidth: 280 }}><EmployeeSelect value={who} onChange={setWho} /></div>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Когда</th><th>Кто</th><th>Действие</th><th>Кого касается</th><th>Детали</th></tr></thead>
          <tbody>
            {list.slice(0, 500).map(l => (
              <tr key={l.id}>
                <td className="nowrap muted">{fmtDateTime(l.at)}</td>
                <td><b>{name(l.actor_id)}</b></td>
                <td>{actionTitle[l.action] ?? l.action}</td>
                <td>{l.employee_id !== l.actor_id ? name(l.employee_id) : ''}</td>
                <td className="muted">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">Записей нет</div>}
      </div>
    </div>
  )
}
