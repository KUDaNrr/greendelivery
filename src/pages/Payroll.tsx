import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { bonusesFor, generatePayroll, payPayroll, payrollTotal } from '../lib/actions'
import { currentPeriod, fmtDateTime, money, periodTitle } from '../lib/calc'
import { ErrorBox, PeriodPicker, Stat, lastPeriods, useAction, useEmployees } from '../components/ui'

export default function Payroll() {
  const { me, can, position } = useAuth()
  const { rows: payrolls } = useTable('payrolls')
  const { rows: positions } = useTable('positions')
  const { rows: waybills } = useTable('waybills')
  const { employees, byId, name } = useEmployees()
  const [period, setPeriod] = useState(currentPeriod())
  const { busy, error, run } = useAction()
  const manager = can('manager')
  if (!me) return null

  if (!manager) {
    const mine = payrolls.filter(p => p.employee_id === me.id).sort((a, b) => b.period.localeCompare(a.period))
    const bonus = bonusesFor(currentPeriod(), waybills).get(me.id) ?? 0
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Моя зарплата</h1>
        <div className="grid g4">
          <Stat icon="💼" tone="blue" label="Оклад" value={money(position?.salary ?? 0)} />
          <Stat icon="⭐" label="Премии в этом месяце" value={money(bonus)} tone="pos" />
          <Stat icon="💵" tone="yellow" label="Ожидается" value={money((position?.salary ?? 0) + bonus)} />
        </div>
        <div className="card table-wrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Месяц</th><th>Оклад</th><th>Премии</th><th>Штраф</th><th>Итого</th><th>Статус</th></tr></thead>
            <tbody>
              {mine.map(p => (
                <tr key={p.id}>
                  <td>{periodTitle(p.period)}</td><td>{money(p.salary)}</td><td className="pos">{money(p.bonus)}</td>
                  <td className={p.penalty ? 'neg' : 'muted'}>{money(p.penalty)}</td><td><b>{money(payrollTotal(p))}</b></td>
                  <td>{p.paid ? <span className="badge green">Выдано {fmtDateTime(p.paid_at)}</span> : <span className="badge yellow">Не выдано</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {mine.length === 0 && <div className="empty">Ведомостей пока нет</div>}
        </div>
      </div>
    )
  }

  const rows = payrolls.filter(p => p.period === period)
    .sort((a, b) => (positions.find(x => x.id === byId.get(a.employee_id)?.position_id)?.sort ?? 99) - (positions.find(x => x.id === byId.get(b.employee_id)?.position_id)?.sort ?? 99))
  const total = rows.reduce((a, p) => a + payrollTotal(p), 0)
  const unpaid = rows.filter(p => !p.paid)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>Зарплатная ведомость</h1>
        <div className="row">
          <PeriodPicker value={period} onChange={setPeriod} periods={lastPeriods()} />
          <button disabled={busy} onClick={() => run(() => generatePayroll(period, employees, positions, waybills, payrolls))}>
            {rows.length ? '↻ Пересчитать' : 'Сформировать ведомость'}
          </button>
          {unpaid.length > 0 && (
            <button className="primary" disabled={busy} onClick={() => run(async () => { for (const p of unpaid) await payPayroll(p, byId.get(p.employee_id), me) })}>
              Выдать всем ({unpaid.length})
            </button>
          )}
        </div>
      </div>
      <div className="muted small">Оклад берётся по должности, премии начисляются автоматически за подтверждённые путевые листы за месяц. При выдаче сумма списывается в финансы как расход «Зарплата».</div>
      <ErrorBox error={error} />
      <div className="grid g4">
        <Stat icon="💼" tone="blue" label={`Фонд · ${periodTitle(period)}`} value={money(total)} />
        <Stat icon="✅" label="Выдано" value={money(rows.filter(p => p.paid).reduce((a, p) => a + payrollTotal(p), 0))} tone="pos" />
        <Stat icon="⏳" label="Осталось выдать" value={money(unpaid.reduce((a, p) => a + payrollTotal(p), 0))} tone={unpaid.length ? 'neg' : undefined} />
      </div>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Сотрудник</th><th>Должность</th><th>Оклад</th><th>Премии</th><th>Штраф</th><th>К выплате</th><th>Статус</th><th></th></tr></thead>
          <tbody>
            {rows.map(p => {
              const e = byId.get(p.employee_id)
              return (
                <tr key={p.id}>
                  <td><b>{name(p.employee_id)}</b></td>
                  <td className="muted">{positions.find(x => x.id === e?.position_id)?.name ?? '—'}</td>
                  <td className="nowrap">{money(p.salary)}</td>
                  <td className="nowrap pos">{money(p.bonus)}</td>
                  <td style={{ width: 130 }}>
                    {p.paid ? <span className={p.penalty ? 'neg' : 'muted'}>{money(p.penalty)}</span> :
                      <input type="number" min={0} defaultValue={p.penalty} onBlur={ev => {
                        const v = Number(ev.target.value) || 0
                        if (v !== p.penalty) run(() => db.update('payrolls', p.id, { penalty: v }))
                      }} />}
                  </td>
                  <td className="nowrap"><b>{money(payrollTotal(p))}</b></td>
                  <td>{p.paid ? <span className="badge green" title={`Выдал ${name(p.paid_by)}`}>Выдано</span> : <span className="badge yellow">Не выдано</span>}</td>
                  <td className="right">{!p.paid && <button disabled={busy} onClick={() => run(() => payPayroll(p, e, me))}>Выдать</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">Ведомость за этот месяц ещё не сформирована</div>}
      </div>
    </div>
  )
}
