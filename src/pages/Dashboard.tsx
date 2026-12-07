import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useTable } from '../lib/store'
import { actionTitle, bonusesFor, endShift, payrollTotal, startShift } from '../lib/actions'
import { driversOf, currentPeriod, currentWeek, fmtDateTime, localDay, money, periodOf, periodTitle, shiftHours, statusTitle } from '../lib/calc'
import { Avatar, ErrorBox, Stat, useAction, useEmployees } from '../components/ui'
import HonorBoard from '../components/HonorBoard'

export default function Dashboard() {
  const { me, can, position } = useAuth()
  const { rows: shifts } = useTable('shifts')
  const { rows: waybills } = useTable('waybills')
  const { rows: payrolls } = useTable('payrolls')
  const { rows: log } = useTable('activity_log')
  const { rows: orders } = useTable('orders')
  const { employees, name } = useEmployees()
  const { busy, error, run } = useAction()
  if (!me) return null

  const period = currentPeriod()
  const myShifts = shifts.filter(s => s.employee_id === me.id)
  const open = myShifts.find(s => !s.ended_at)
  const hours = myShifts.filter(s => periodOf(localDay(s.started_at)) === period).reduce((a, s) => a + shiftHours(s), 0)
  const myWaybills = waybills.filter(w => driversOf(w).includes(me.id))
  const doneThisMonth = myWaybills.filter(w => w.status === 'approved' && w.approved_at && periodOf(localDay(w.approved_at)) === period)
  const week = currentWeek()
  const bonus = bonusesFor(week, waybills).get(me.id) ?? 0
  const myPay = payrolls.find(p => p.employee_id === me.id && p.period === week)
  const active = myWaybills.filter(w => w.status === 'planned' || w.status === 'in_progress')

  const pendingPeople = can('staff') ? employees.filter(e => e.link_status === 'pending' || e.status === 'pending') : []
  const toApprove = can('waybills') ? waybills.filter(w => w.status === 'done') : []
  const newOrders = can('orders') ? orders.filter(o => o.status === 'new') : []
  const onShift = shifts.filter(s => !s.ended_at)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="truck">🚚</div>
        <div className="row between" style={{ alignItems: 'flex-end', position: 'relative' }}>
          <div className="row" style={{ gap: 16 }}>
            <Avatar e={me} lg />
            <div>
              <h1>Привет, {me.nickname}!</h1>
              <div className="sub">{position?.name ?? 'Сотрудник'} · {periodTitle(period)}</div>
            </div>
          </div>
          <div className="row">
            {open
              ? <><span className="badge green live">На смене с {fmtDateTime(open.started_at)}</span>
                  <button className="big" disabled={busy} onClick={() => run(() => endShift(me, open.id))}>⏹ Закончить смену</button></>
              : <button className="primary big" disabled={busy} onClick={() => run(() => startShift(me))}>▶ Начать смену</button>}
          </div>
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="grid g4">
        <Link to="/waybills/new" className="tile"><div className="chip">🗺️</div><div><b>Новый путевой лист</b><span>Маршрут по карте и расчёт цены</span></div></Link>
        <Link to="/waybills" className="tile"><div className="chip">📋</div><div><b>Путевые листы</b><span>Все рейсы и их статусы</span></div></Link>
        <Link to="/orders" className="tile"><div className="chip">📦</div><div><b>Заказы клиентов</b><span>Новые заявки и их статусы</span></div></Link>
        <Link to="/payroll" className="tile"><div className="chip">💰</div><div><b>Зарплата</b><span>Оклад, премии, выплаты</span></div></Link>
      </div>

      <div className="grid g4">
        <Stat icon="🚚" tone="blue" label={`Рейсов за ${periodTitle(period).toLowerCase()}`} value={doneThisMonth.length} />
        <Stat icon="⏱️" tone="violet" label="Часов на смене" value={hours.toFixed(1)} />
        <Stat icon="⭐" tone="pos" label="Премия за неделю" value={money(bonus)} />
        <Stat icon="💵" tone="yellow" label="К выплате за неделю" value={myPay ? money(payrollTotal(myPay)) : money((position?.salary ?? 0) + bonus)} />
        <Stat icon="⚠️" tone={me.warnings ? 'neg' : 'blue'} label="Выговоры" value={`${me.warnings}/3`} />
      </div>

      <HonorBoard />

      {(pendingPeople.length > 0 || toApprove.length > 0 || newOrders.length > 0) && (
        <div className="card" style={{ borderColor: 'rgba(255,200,87,.35)' }}>
          <h2>🔔 Ждут решения</h2>
          <div className="stack">
            {pendingPeople.map(e => (
              <div key={e.id} className="row between">
                <span>👤 Заявка сотрудника <b>{e.nickname}</b> {e.status === 'active' ? '(привязка аккаунта)' : '(новый)'}</span>
                <Link to="/staff">Открыть</Link>
              </div>
            ))}
            {newOrders.map(o => (
              <div key={o.id} className="row between">
                <span>📦 Новый заказ клиента №{o.number}: {o.from_label || '?'} → {o.to_label || '?'}</span>
                <Link to="/orders">Открыть</Link>
              </div>
            ))}
            {toApprove.map(w => (
              <div key={w.id} className="row between">
                <span>🗺️ Путевой лист №{w.number} ({driversOf(w).map(name).join(', ')}) выполнен, нужно подтвердить</span>
                <Link to={`/waybills/${w.id}`}>Открыть</Link>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid g2">
        <div className="card">
          <div className="row between"><h2>🚛 Мои рейсы</h2><Link to="/waybills/new">+ Новый путевой лист</Link></div>
          {active.length === 0 ? <div className="empty">Активных рейсов нет</div> : (
            <table><tbody>
              {active.map(w => (
                <tr key={w.id}>
                  <td><Link to={`/waybills/${w.id}`}>№{w.number}</Link></td>
                  <td>{w.from_label || '?'} → {w.to_label || '?'}</td>
                  <td><span className="badge blue">{statusTitle[w.status]}</span></td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
        <div className="card">
          <h2>🟢 Сейчас на смене ({onShift.length})</h2>
          {onShift.length === 0 ? <div className="empty">Никого нет</div> : (
            <div className="row">{onShift.map(s => <span key={s.id} className="badge green">{name(s.employee_id)}</span>)}</div>
          )}
          <h2 className="mt">🕑 Последние события</h2>
          <div className="stack small" style={{ gap: 6 }}>
            {[...log].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12).map(l => (
              <div key={l.id}>
                <span className="muted">{fmtDateTime(l.at)}</span> <b>{name(l.actor_id)}</b> {actionTitle[l.action] ?? l.action}
                {l.employee_id && l.employee_id !== l.actor_id ? <> → {name(l.employee_id)}</> : null}
                {l.details ? <span className="muted"> ({l.details})</span> : null}
              </div>
            ))}
            {log.length === 0 && <div className="muted">Пока пусто</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
