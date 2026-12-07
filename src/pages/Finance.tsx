import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { currentPeriod, fmtDate, money, periodOf, periodTitle, today } from '../lib/calc'
import type { Transaction } from '../lib/types'
import MonthReportButton from '../components/MonthReport'
import { EmployeeSelect, ErrorBox, Field, Modal, PeriodPicker, Stat, lastPeriods, useAction, useEmployees } from '../components/ui'

const CATEGORIES = {
  income: ['Перевозка', 'Пополнение', 'Инвестиции', 'Прочее'],
  expense: ['Зарплата', 'Премии', 'Топливо', 'Ремонт', 'Покупка транспорта', 'Аренда', 'Налоги', 'Прочее'],
}

export default function Finance() {
  const { me } = useAuth()
  const { rows: tx } = useTable('transactions')
  const { name } = useEmployees()
  const [period, setPeriod] = useState(currentPeriod())
  const [form, setForm] = useState<Partial<Transaction> | null>(null)
  const { busy, error, run } = useAction()

  const sum = (list: Transaction[], kind: Transaction['kind']) => list.filter(t => t.kind === kind).reduce((a, t) => a + t.amount, 0)
  const inPeriod = tx.filter(t => periodOf(t.date) === period).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const income = sum(inPeriod, 'income'), expense = sum(inPeriod, 'expense')
  const balance = sum(tx, 'income') - sum(tx, 'expense')

  const periods = Array.from(new Set([...lastPeriods(), ...tx.map(t => periodOf(t.date))])).sort().reverse()
  const monthly = periods.map(p => {
    const l = tx.filter(t => periodOf(t.date) === p)
    return { p, inc: sum(l, 'income'), exp: sum(l, 'expense') }
  }).filter(m => m.inc || m.exp)

  const byCat = new Map<string, number>()
  inPeriod.filter(t => t.kind === 'expense').forEach(t => byCat.set(t.category || 'Прочее', (byCat.get(t.category || 'Прочее') ?? 0) + t.amount))
  const maxCat = Math.max(1, ...byCat.values())

  const save = () => run(async () => {
    if (!form?.amount || form.amount <= 0) throw new Error('Укажите сумму')
    await db.insert('transactions', {
      date: form.date ?? today(), kind: form.kind ?? 'income', category: form.category ?? '', amount: Math.round(form.amount),
      comment: form.comment ?? '', employee_id: form.employee_id ?? null, created_by: me?.id,
    })
    await log(me, 'transaction', `${form.kind === 'expense' ? '-' : '+'}${form.amount} ${form.category ?? ''}`)
    setForm(null)
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>Финансы</h1>
        <div className="row">
          <PeriodPicker value={period} onChange={setPeriod} periods={periods} />
          <MonthReportButton period={period} />
          <button className="primary" onClick={() => setForm({ kind: 'income', date: today(), category: 'Перевозка' })}>+ Операция</button>
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="grid g4">
        <Stat icon="🏦" label="Баланс компании" value={money(balance)} tone={balance >= 0 ? 'pos' : 'neg'} />
        <Stat icon="📈" label={`Доход · ${periodTitle(period)}`} value={'+' + money(income)} tone="pos" />
        <Stat icon="📉" label="Расход" value={(expense ? '−' : '') + money(expense)} tone="neg" />
        <Stat icon="🧾" label="Итог месяца" value={money(income - expense)} tone={income - expense >= 0 ? 'pos' : 'neg'} />
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>📅 По месяцам</h2>
          <table>
            <thead><tr><th>Месяц</th><th className="right">Доход</th><th className="right">Расход</th><th className="right">Итого</th></tr></thead>
            <tbody>
              {monthly.map(m => (
                <tr key={m.p} style={{ cursor: 'pointer' }} onClick={() => setPeriod(m.p)}>
                  <td>{periodTitle(m.p)}</td>
                  <td className="right pos nowrap">+{money(m.inc)}</td>
                  <td className="right neg nowrap">−{money(m.exp)}</td>
                  <td className={'right nowrap ' + (m.inc - m.exp >= 0 ? 'pos' : 'neg')}>{money(m.inc - m.exp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {monthly.length === 0 && <div className="empty">Операций пока нет</div>}
        </div>
        <div className="card">
          <h2>📊 Расходы по статьям</h2>
          <div className="stack">
            {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
              <div key={c}>
                <div className="row between small"><span>{c}</span><span>{money(v)}</span></div>
                <div className="bar"><div style={{ width: `${(v / maxCat) * 100}%`, background: 'var(--red)' }} /></div>
              </div>
            ))}
            {byCat.size === 0 && <div className="empty">Расходов в этом месяце нет</div>}
          </div>
        </div>
      </div>

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Дата</th><th>Статья</th><th className="right">Сумма</th><th>Комментарий</th><th>Сотрудник</th><th>Внёс</th><th></th></tr></thead>
          <tbody>
            {inPeriod.map(t => (
              <tr key={t.id}>
                <td className="nowrap">{fmtDate(t.date)}</td>
                <td>{t.category || '—'}</td>
                <td className={'right nowrap ' + (t.kind === 'income' ? 'pos' : 'neg')}>{t.kind === 'income' ? '+' : '−'}{money(t.amount)}</td>
                <td>{t.comment}</td>
                <td>{t.employee_id ? name(t.employee_id) : ''}</td>
                <td className="muted">{t.created_by ? name(t.created_by) : ''}</td>
                <td className="right">{!t.waybill_id && !t.payroll_id && <button className="ghost" disabled={busy} onClick={() => run(() => db.remove('transactions', t.id))}>Удалить</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {inPeriod.length === 0 && <div className="empty">В этом месяце операций нет</div>}
      </div>

      {form && (
        <Modal title="Новая операция" onClose={() => setForm(null)}>
          <div className="form">
            <Field label="Тип">
              <select value={form.kind} onChange={e => { const kind = e.target.value as Transaction['kind']; setForm({ ...form, kind, category: CATEGORIES[kind][0] }) }}>
                <option value="income">Доход</option><option value="expense">Расход</option>
              </select>
            </Field>
            <Field label="Статья">
              <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES[form.kind ?? 'income'].map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Сумма, ₽"><input type="number" min={0} value={form.amount ?? ''} onChange={e => setForm({ ...form, amount: Number(e.target.value) })} /></Field>
            <Field label="Дата"><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Сотрудник (если касается)"><EmployeeSelect value={form.employee_id ?? null} onChange={v => setForm({ ...form, employee_id: v })} /></Field>
            <Field label="Комментарий" wide><input value={form.comment ?? ''} onChange={e => setForm({ ...form, comment: e.target.value })} /></Field>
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
