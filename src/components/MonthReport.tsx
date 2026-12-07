// Month summary as ready-to-post text (VK group / chat): money, trips, best drivers, reviews, staff changes.
import { useState } from 'react'
import { useTable } from '../lib/store'
import { localDay, money, periodOf, periodTitle } from '../lib/calc'
import { driverScores } from './HonorBoard'
import { Modal, useEmployees } from './ui'

export function buildMonthReport(period: string, d: {
  company: string
  transactions: { date: string; kind: 'income' | 'expense'; category: string; amount: number }[]
  waybills: Parameters<typeof driverScores>[0]
  reviews: Parameters<typeof driverScores>[1]
  orders: { status: string; updated_at: string }[]
  log: { action: string; at: string }[]
  activeStaff: number
  nick: (id: string) => string
}) {
  const inP = (day: string | null | undefined) => !!day && periodOf(localDay(day)) === period
  const tx = d.transactions.filter(t => periodOf(t.date) === period)
  const income = tx.filter(t => t.kind === 'income').reduce((a, t) => a + Number(t.amount), 0)
  const expense = tx.filter(t => t.kind === 'expense').reduce((a, t) => a + Number(t.amount), 0)
  const salary = tx.filter(t => t.kind === 'expense' && /зарплат|преми/i.test(t.category)).reduce((a, t) => a + Number(t.amount), 0)
  const trips = d.waybills.filter(w => w.status === 'approved' && inP(w.approved_at))
  const km = trips.reduce((a, w) => a + (Number(w.distance_km) || 0), 0)
  const revs = d.reviews.filter(r => inP(r.created_at))
  const avg = revs.length ? revs.reduce((a, r) => a + r.rating, 0) / revs.length : 0
  const ordersDone = d.orders.filter(o => o.status === 'done' && inP(o.updated_at)).length
  const monthTrips = trips as typeof d.waybills
  const top = driverScores(monthTrips, revs).filter(s => s.trips > 0).slice(0, 3)
  const count = (a: string) => d.log.filter(l => l.action === a && inP(l.at)).length
  const medals = ['🥇', '🥈', '🥉']

  const lines = [
    `📊 ${d.company}: итоги за ${periodTitle(period).toLowerCase()}`,
    '',
    `💰 Доход: ${money(income)}`,
    `💸 Расходы: ${money(expense)}${salary ? ` (из них зарплаты и премии ${money(salary)})` : ''}`,
    `${income - expense >= 0 ? '📈' : '📉'} Прибыль: ${money(income - expense)}`,
    '',
    `🚚 Рейсов выполнено: ${trips.length}, проехали ≈ ${Math.round(km)} км`,
    `📦 Заказов клиентов выполнено: ${ordersDone}`,
    revs.length ? `⭐ Отзывов: ${revs.length}, средняя оценка ${avg.toFixed(1)} из 5` : '⭐ Отзывов за месяц не было',
    `👥 Сотрудников в штате: ${d.activeStaff}${count('employee_approved') + count('employee_added') ? `, новых: ${count('employee_approved') + count('employee_added')}` : ''}${count('employee_fired') ? `, ушли: ${count('employee_fired')}` : ''}`,
  ]
  if (top.length) {
    lines.push('', '🏆 Лучшие водители месяца:')
    top.forEach((s, i) => lines.push(`${medals[i]} ${d.nick(s.id)}: ${s.trips} рейс., ${Math.round(s.km)} км${s.reviews ? `, ★ ${s.rating.toFixed(1)}` : ''}`))
  }
  lines.push('', 'Спасибо всем за работу! 💚', '', '🎮 Игровой проект GreenTech RolePlay, все события вымышлены.')
  return lines.join('\n')
}

export default function MonthReportButton({ period }: { period: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>📄 Отчёт за месяц</button>
      {open && <MonthReportModal period={period} onClose={() => setOpen(false)} />}
    </>
  )
}

function MonthReportModal({ period, onClose }: { period: string; onClose: () => void }) {
  const { rows: company } = useTable('company_info')
  const { rows: transactions } = useTable('transactions')
  const { rows: waybills } = useTable('waybills')
  const { rows: reviews } = useTable('reviews')
  const { rows: orders } = useTable('orders')
  const { rows: log } = useTable('activity_log')
  const { employees, name } = useEmployees()
  const [copied, setCopied] = useState(false)
  const text = buildMonthReport(period, {
    company: company[0]?.name ?? 'GreenDelivery', transactions, waybills, reviews, orders, log,
    activeStaff: employees.filter(e => e.status === 'active').length, nick: name,
  })
  const [edited, setEdited] = useState(text)
  return (
    <Modal title={`Отчёт: ${periodTitle(period)}`} onClose={onClose}>
      <div className="muted small">Текст можно поправить перед копированием. Подходит для поста в группу или беседу ВК.</div>
      <textarea className="mt" rows={18} value={edited} onChange={e => setEdited(e.target.value)} style={{ fontFamily: 'inherit' }} />
      <div className="row mt between">
        <button className="ghost" onClick={() => setEdited(text)}>Сбросить правки</button>
        <div className="row">
          <button onClick={onClose}>Закрыть</button>
          <button className="primary" onClick={() => navigator.clipboard?.writeText(edited).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}>
            {copied ? '✓ Скопировано' : '📋 Скопировать'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
