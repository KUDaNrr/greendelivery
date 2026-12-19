// Promotion hints: who already meets the thresholds set by leadership (days in staff, trips, rating, online).
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { driversOf } from '../lib/calc'
import type { Employee, Position } from '../lib/types'
import { fmtMinutes } from '../lib/online'
import { ErrorBox, Modal, useAction, useEmployees } from './ui'
import { useWarnings } from './Warnings'
import { useQuizResults } from './Quiz'

export interface PromoRule { from: string; to: string; days: number; trips: number; rating: number; online: number; quiz?: boolean }

const DEFAULTS: [string, string, number, number, number, number][] = [
  ['Стажёр', 'Водитель', 7, 5, 0, 0],
  ['Водитель', 'Старший водитель', 30, 40, 4.5, 0],
  ['Механик', 'Старший механик', 30, 0, 0, 0],
]

export function usePromoRules(): PromoRule[] {
  const { rows: company } = useTable('company_info')
  const { rows: positions } = useTable('positions')
  const saved = company[0]?.settings?.promotions as PromoRule[] | undefined
  if (saved) return saved
  const id = (n: string) => positions.find(p => p.name === n)?.id ?? ''
  return DEFAULTS.map(([f, t, days, trips, rating, online]) => ({ from: id(f), to: id(t), days, trips, rating, online, quiz: f === 'Стажёр' })).filter(r => r.from && r.to)
}

interface Check { label: string; ok: boolean }
interface Candidate { e: Employee; rule: PromoRule; checks: Check[]; ready: boolean }

export function usePromotionCandidates(): Candidate[] {
  const rules = usePromoRules()
  const { rows: waybills } = useTable('waybills')
  const { rows: reviews } = useTable('reviews')
  const { rows: online } = useTable('game_online')
  const { employees } = useEmployees()
  const warns = useWarnings()
  const quiz = useQuizResults()
  const lastWeek = [...new Set(online.map(o => o.week_start))].sort().pop()
  const now = Date.now()
  return employees.filter(e => e.status === 'active').flatMap(e => {
    const rule = rules.find(r => r.from === e.position_id)
    if (!rule) return []
    const days = Math.floor((now - new Date(e.hired_at + 'T00:00:00').getTime()) / 86400000)
    const trips = waybills.filter(w => w.status === 'approved' && driversOf(w).includes(e.id)).length
    const rs = reviews.filter(r => r.driver_ids.includes(e.id))
    const rating = rs.length ? rs.reduce((a, r) => a + r.rating, 0) / rs.length : 0
    const mins = online.find(o => o.week_start === lastWeek && (o.employee_id === e.id || o.nickname.toLowerCase() === e.nickname.toLowerCase()))?.minutes ?? 0
    const checks: Check[] = [
      { label: `стаж ${days}/${rule.days} дн.`, ok: days >= rule.days },
      ...(rule.trips ? [{ label: `рейсы ${trips}/${rule.trips}`, ok: trips >= rule.trips }] : []),
      ...(rule.rating ? [{ label: `рейтинг ${rs.length ? rating.toFixed(1) : '—'}/${rule.rating}`, ok: rs.length > 0 && rating >= rule.rating }] : []),
      ...(rule.online ? [{ label: `онлайн ${fmtMinutes(mins)}/${fmtMinutes(rule.online)}`, ok: mins >= rule.online }] : []),
      ...(rule.quiz ? [{ label: quiz.passed(e.id) ? 'тест сдан' : 'тест не сдан', ok: quiz.passed(e.id) }] : []),
      { label: `выговоры ${warns.count(e)}/3`, ok: warns.count(e) === 0 },
    ]
    return [{ e, rule, checks, ready: checks.every(c => c.ok) }]
  }).sort((a, b) => Number(b.ready) - Number(a.ready) || b.checks.filter(c => c.ok).length - a.checks.filter(c => c.ok).length)
}

export default function Promotions() {
  const { can, me } = useAuth()
  const { rows: positions } = useTable('positions')
  const candidates = usePromotionCandidates()
  const [all, setAll] = useState(false)
  const [setup, setSetup] = useState(false)
  const { busy, error, run } = useAction()
  const pos = (id: string) => positions.find(p => p.id === id)?.name ?? '—'
  const ready = candidates.filter(c => c.ready)
  const shown = all ? candidates : ready
  const promote = (c: Candidate) => run(async () => {
    await db.update('employees', c.e.id, { position_id: c.rule.to })
    await log(me, 'position_changed', `${pos(c.rule.from)} → ${pos(c.rule.to)} (повышение)`, c.e.id)
  })

  return (
    <div className="card stack">
      <div className="row between">
        <h2 style={{ margin: 0 }}>📈 Готовы к повышению {ready.length > 0 && <span className="badge green">{ready.length}</span>}</h2>
        <div className="row">
          <button className="ghost small" onClick={() => setAll(!all)}>{all ? 'Только готовые' : `Все кандидаты (${candidates.length})`}</button>
          {can('roles') && <button className="ghost small" onClick={() => setSetup(true)}>⚙️ Пороги</button>}
        </div>
      </div>
      <ErrorBox error={error} />
      {shown.length === 0 ? <div className="muted">{all ? 'Для текущих должностей правила повышения не заданы' : 'Пока никто не выполнил условия для повышения'}</div> : (
        <div className="stack" style={{ gap: 8 }}>
          {shown.map(c => (
            <div key={c.e.id} className={'promo-row' + (c.ready ? ' ready' : '')}>
              <div style={{ minWidth: 170 }}><b>{c.e.nickname}</b><div className="muted small">{pos(c.rule.from)} → <b>{pos(c.rule.to)}</b></div></div>
              <div className="row grow" style={{ gap: 6 }}>
                {c.checks.map(ch => <span key={ch.label} className={'badge ' + (ch.ok ? 'green' : 'red')}>{ch.label}</span>)}
              </div>
              {can('roles') && c.ready && <button className="primary" disabled={busy} onClick={() => promote(c)}>Повысить</button>}
            </div>
          ))}
        </div>
      )}
      {setup && <RulesModal positions={positions} onClose={() => setSetup(false)} />}
    </div>
  )
}

function RulesModal({ positions, onClose }: { positions: Position[]; onClose: () => void }) {
  const { rows: company } = useTable('company_info')
  const [rules, setRules] = useState<PromoRule[]>(usePromoRules())
  const { busy, error, run } = useAction()
  const sorted = [...positions].sort((a, b) => a.sort - b.sort)
  const upd = (i: number, p: Partial<PromoRule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const sel = (v: string, on: (v: string) => void) => (
    <select value={v} onChange={e => on(e.target.value)}>
      <option value="">—</option>
      {sorted.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
  const num = (v: number, on: (v: number) => void, step = 1) => <input type="number" min={0} step={step} value={v} onChange={e => on(Number(e.target.value) || 0)} />
  return (
    <Modal title="Пороги для повышения" onClose={onClose}>
      <div className="muted small">0 значит, что условие не проверяется. Онлайн берётся за последнюю загруженную неделю из ЛК, в минутах. Выговоров должно быть 0.</div>
      <div className="table-wrap mt">
        <table className="promo-rules">
          <thead><tr><th>Из</th><th>В</th><th>Стаж, дн.</th><th>Рейсов</th><th>Рейтинг</th><th>Онлайн, мин</th><th title="Нужно сдать тест по правилам">Тест</th><th></th></tr></thead>
          <tbody>
            {rules.map((r, i) => (
              <tr key={i}>
                <td>{sel(r.from, v => upd(i, { from: v }))}</td>
                <td>{sel(r.to, v => upd(i, { to: v }))}</td>
                <td>{num(r.days, v => upd(i, { days: v }))}</td>
                <td>{num(r.trips, v => upd(i, { trips: v }))}</td>
                <td>{num(r.rating, v => upd(i, { rating: Math.min(5, v) }), 0.1)}</td>
                <td>{num(r.online, v => upd(i, { online: v }), 30)}</td>
                <td><input type="checkbox" checked={!!r.quiz} onChange={e => upd(i, { quiz: e.target.checked })} /></td>
                <td><button className="ghost" onClick={() => setRules(rules.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt"><button className="ghost" onClick={() => setRules([...rules, { from: '', to: '', days: 7, trips: 0, rating: 0, online: 0 }])}>+ Правило</button></div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={() => run(async () => {
          const clean = rules.filter(r => r.from && r.to && r.from !== r.to)
          await db.update('company_info', 1, { settings: { ...(company[0]?.settings ?? {}), promotions: clean } })
          onClose()
        })}>Сохранить</button>
      </div>
    </Modal>
  )
}
