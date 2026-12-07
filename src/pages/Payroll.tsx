import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { bonusesFor, generatePayroll, payPayroll, payrollTotal } from '../lib/actions'
import { currentWeek, fmtDateTime, money, periodTitle } from '../lib/calc'
import type { Payroll } from '../lib/types'
import { ErrorBox, PeriodPicker, Stat, lastWeeks, useAction, useEmployees } from '../components/ui'

export default function Payroll() {
  const { me, can, position } = useAuth()
  const { rows: payrolls } = useTable('payrolls')
  const { rows: positions } = useTable('positions')
  const { rows: waybills } = useTable('waybills')
  const { employees, byId, name } = useEmployees()
  const [period, setPeriod] = useState(currentWeek())
  const { busy, error, run } = useAction()
  const [payout, setPayout] = useState(false)
  const manager = can('payroll')
  if (!me) return null

  if (!manager) {
    const mine = payrolls.filter(p => p.employee_id === me.id).sort((a, b) => b.period.localeCompare(a.period))
    const bonus = bonusesFor(currentWeek(), waybills).get(me.id) ?? 0
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Моя зарплата</h1>
        <div className="grid g4">
          <Stat icon="💼" tone="blue" label="Оклад" value={money(position?.salary ?? 0)} />
          <Stat icon="⭐" label="Премии за эту неделю" value={money(bonus)} tone="pos" />
          <Stat icon="💵" tone="yellow" label="Ожидается" value={money((position?.salary ?? 0) + bonus)} />
        </div>
        <div className="card table-wrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Период</th><th>Оклад</th><th>Премии</th><th>Штраф</th><th>Итого</th><th>Статус</th></tr></thead>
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
          <PeriodPicker value={period} onChange={setPeriod} periods={Array.from(new Set([...lastWeeks(), ...payrolls.map(p => p.period)])).sort().reverse()} />
          <button disabled={busy} onClick={() => run(() => generatePayroll(period, employees, positions, waybills, payrolls))}>
            {rows.length ? '↻ Пересчитать' : 'Сформировать ведомость'}
          </button>
          {unpaid.length > 0 && (
            <button className="primary" onClick={() => setPayout(!payout)}>{payout ? 'Закрыть режим выплаты' : `💸 Режим выплаты (${unpaid.length})`}</button>
          )}
        </div>
      </div>
      <div className="muted small">Оклад берётся по должности, премии начисляются автоматически за подтверждённые путевые листы за неделю (пн–вс). Зарплата выдаётся раз в неделю. При выдаче сумма списывается в финансы как расход «Зарплата».</div>
      <ErrorBox error={error} />
      {payout && unpaid.length > 0 && (
        <PayoutPanel rows={unpaid} name={name} busy={busy}
          onPaid={p => run(() => payPayroll(p, byId.get(p.employee_id), me))}
          onPaidAll={() => run(async () => { for (const p of unpaid) await payPayroll(p, byId.get(p.employee_id), me) })} />
      )}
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
        {rows.length === 0 && <div className="empty">Ведомость за эту неделю ещё не сформирована</div>}
      </div>
    </div>
  )
}

/** Step-by-step helper for paying salaries by hand in the game's personal cabinet (ЛК → Панель лидера). */
function PayoutPanel({ rows, name, busy, onPaid, onPaidAll }: {
  rows: Payroll[]; name: (id: string | null) => string; busy: boolean; onPaid: (p: Payroll) => void; onPaidAll: () => void
}) {
  const [copied, setCopied] = useState('')
  const [confirmAll, setConfirmAll] = useState(false)
  const copy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(c => (c === key ? '' : c)), 1500) })
  }
  const sum = rows.reduce((a, p) => a + payrollTotal(p), 0)
  return (
    <div className="card stack payout">
      <div className="row between">
        <h2 style={{ margin: 0 }}>💸 Выплата через ЛК игры</h2>
        <span className="muted">Осталось: <b>{rows.length}</b> чел. на <b>{money(sum)}</b></span>
      </div>
      <div className="muted small">
        Откройте <a href="https://greentech-rp.com/ucp/" target="_blank" rel="noreferrer">ЛК → Панель лидера</a>. Для каждого:
        нажмите на ник в списке ЛК, вставьте сумму (кнопка «сумма» копирует её цифрами), нажмите «Выдать» в ЛК, затем здесь «✓ Выдал».
        Проверьте, что в банке фракции хватает денег.
      </div>
      <div className="stack" style={{ gap: 8 }}>
        {rows.map((p, i) => {
          const nick = name(p.employee_id)
          const amount = String(payrollTotal(p))
          return (
            <div key={p.id} className={'payout-row' + (i === 0 ? ' next' : '')}>
              <span className="muted small" style={{ width: 22 }}>{i + 1}</span>
              <button className="ghost mono" title="Скопировать ник" onClick={() => copy(p.id + 'n', nick)}>{copied === p.id + 'n' ? '✓ скопировано' : `📋 ${nick}`}</button>
              <button className="mono" title="Скопировать сумму цифрами" onClick={() => copy(p.id + 'a', amount)}>{copied === p.id + 'a' ? '✓ скопировано' : `📋 ${money(payrollTotal(p))}`}</button>
              <span className="grow" />
              <button className="primary" disabled={busy} onClick={() => onPaid(p)}>✓ Выдал</button>
            </div>
          )
        })}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {confirmAll ? <>
          <span className="small">Отметить всех как выданных, не выплачивая по одному?</span>
          <button className="primary" disabled={busy} onClick={() => { setConfirmAll(false); onPaidAll() }}>Да, всё выдано</button>
          <button className="ghost" onClick={() => setConfirmAll(false)}>Нет</button>
        </> : <button className="ghost" onClick={() => setConfirmAll(true)}>Отметить всех выданными</button>}
      </div>
    </div>
  )
}
