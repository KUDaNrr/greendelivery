import { useState } from 'react'
import { db, useTable } from '../lib/store'
import { accessTitle, money } from '../lib/calc'
import type { BonusRule, Position } from '../lib/types'
import { ErrorBox, Field, useAction } from '../components/ui'

const ruleKind: Record<BonusRule['kind'], string> = {
  per_waybill: '₽ за каждый рейс', per_km: '₽ за километр', percent_of_price: '% от стоимости заказа',
}

export default function Settings() {
  const { rows: positions } = useTable('positions')
  const { rows: rules } = useTable('bonus_rules')
  const { rows: company } = useTable('company_info')
  const { busy, error, run } = useAction()
  const [np, setNp] = useState<Partial<Position>>({ name: '', salary: 100000, access: 'employee' })
  const [nr, setNr] = useState<Partial<BonusRule>>({ name: '', kind: 'per_waybill', value: 1000 })
  const c = company[0]

  const updPos = (p: Position, patch: Partial<Position>) => run(() => db.update('positions', p.id, patch))
  const updRule = (r: BonusRule, patch: Partial<BonusRule>) => run(() => db.update('bonus_rules', r.id, patch))

  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1 style={{ margin: 0 }}>Настройки</h1>
      <ErrorBox error={error} />

      <div className="card">
        <h2>Должности и оклады</h2>
        <div className="muted small" style={{ marginBottom: 8 }}>
          «Руководство» управляет всем, включая настройки. «Руководство отдела» ведёт штат, финансы, ведомости и подтверждает путевые листы. «Сотрудник» видит штат, свои рейсы и свою зарплату.
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Название</th><th>Оклад</th><th>Доступ</th><th></th></tr></thead>
            <tbody>
              {[...positions].sort((a, b) => a.sort - b.sort).map(p => (
                <tr key={p.id}>
                  <td style={{ width: 70 }}><input type="number" defaultValue={p.sort} onBlur={e => Number(e.target.value) !== p.sort && updPos(p, { sort: Number(e.target.value) })} /></td>
                  <td><input defaultValue={p.name} onBlur={e => e.target.value !== p.name && updPos(p, { name: e.target.value })} /></td>
                  <td style={{ width: 150 }}><input type="number" defaultValue={p.salary} onBlur={e => Number(e.target.value) !== p.salary && updPos(p, { salary: Number(e.target.value) })} /></td>
                  <td style={{ width: 210 }}>
                    <select value={p.access} onChange={e => updPos(p, { access: e.target.value as Position['access'] })}>
                      {Object.entries(accessTitle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td className="right"><button className="ghost" disabled={busy} onClick={() => run(() => db.remove('positions', p.id))}>Удалить</button></td>
                </tr>
              ))}
              <tr>
                <td></td>
                <td><input placeholder="Новая должность" value={np.name} onChange={e => setNp({ ...np, name: e.target.value })} /></td>
                <td><input type="number" value={np.salary} onChange={e => setNp({ ...np, salary: Number(e.target.value) })} /></td>
                <td>
                  <select value={np.access} onChange={e => setNp({ ...np, access: e.target.value as Position['access'] })}>
                    {Object.entries(accessTitle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td className="right"><button className="primary" disabled={busy || !np.name} onClick={() => run(async () => {
                  await db.insert('positions', { ...np, sort: Math.max(0, ...positions.map(p => p.sort)) + 1 }); setNp({ name: '', salary: 100000, access: 'employee' })
                })}>Добавить</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Бонусная система</h2>
        <div className="muted small" style={{ marginBottom: 8 }}>Премия водителю считается автоматически при подтверждении путевого листа: сумма всех включённых правил.</div>
        <table>
          <thead><tr><th>Правило</th><th>Тип</th><th>Значение</th><th>Вкл.</th><th></th></tr></thead>
          <tbody>
            {rules.map(r => (
              <tr key={r.id}>
                <td><input defaultValue={r.name} onBlur={e => e.target.value !== r.name && updRule(r, { name: e.target.value })} /></td>
                <td className="muted">{ruleKind[r.kind]}</td>
                <td style={{ width: 140 }}><input type="number" defaultValue={r.value} onBlur={e => Number(e.target.value) !== r.value && updRule(r, { value: Number(e.target.value) })} /></td>
                <td><input type="checkbox" checked={r.active} onChange={e => updRule(r, { active: e.target.checked })} /></td>
                <td className="right"><button className="ghost" disabled={busy} onClick={() => run(() => db.remove('bonus_rules', r.id))}>Удалить</button></td>
              </tr>
            ))}
            <tr>
              <td><input placeholder="Название правила" value={nr.name} onChange={e => setNr({ ...nr, name: e.target.value })} /></td>
              <td>
                <select value={nr.kind} onChange={e => setNr({ ...nr, kind: e.target.value as BonusRule['kind'] })}>
                  {Object.entries(ruleKind).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </td>
              <td><input type="number" value={nr.value} onChange={e => setNr({ ...nr, value: Number(e.target.value) })} /></td>
              <td></td>
              <td className="right"><button className="primary" disabled={busy || !nr.name} onClick={() => run(async () => {
                await db.insert('bonus_rules', { ...nr, active: true }); setNr({ name: '', kind: 'per_waybill', value: 1000 })
              })}>Добавить</button></td>
            </tr>
          </tbody>
        </table>
        <div className="muted small mt">Пример: рейс 20 км за {money(100000)} даёт премию {money(rules.filter(r => r.active).reduce((a, r) => a + (r.kind === 'per_waybill' ? r.value : r.kind === 'per_km' ? r.value * 20 : r.value * 1000), 0))}.</div>
      </div>

      {c && (
        <div className="card">
          <h2>Карта</h2>
          <div className="form" style={{ maxWidth: 420 }}>
            <Field label="Масштаб: км на 1 пиксель карты (карта 3072 px)">
              <input type="number" step={0.001} defaultValue={c.settings.km_per_px ?? 0.01}
                onBlur={e => run(() => db.update('company_info', 1, { settings: { ...c.settings, km_per_px: Number(e.target.value) } }))} />
            </Field>
          </div>
          <div className="muted small mt">Сейчас вся карта по ширине ≈ {Math.round(3072 * (c.settings.km_per_px ?? 0.01))} км. Расстояние в путевых листах считается по этому масштабу.</div>
        </div>
      )}
    </div>
  )
}
