// Board of honour: best drivers of the week or month by approved trips, distance, earnings and client rating.
import { useState } from 'react'
import { useTable } from '../lib/store'
import { driversOf, money } from '../lib/calc'
import type { Review, Waybill } from '../lib/types'
import { Avatar, useEmployees } from './ui'

export interface DriverScore { id: string; trips: number; km: number; earned: number; rating: number; reviews: number }

/** Start of the current week (Monday 00:00) or month, local time */
export function rangeStart(kind: 'week' | 'month', now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), kind === 'month' ? 1 : now.getDate())
  if (kind === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

export function driverScores(waybills: Waybill[], reviews: Review[], from?: Date): DriverScore[] {
  const m = new Map<string, DriverScore>()
  const get = (id: string) => m.get(id) ?? (m.set(id, { id, trips: 0, km: 0, earned: 0, rating: 0, reviews: 0 }), m.get(id)!)
  for (const w of waybills) {
    if (w.status !== 'approved' || !w.approved_at || (from && new Date(w.approved_at) < from)) continue
    const ds = driversOf(w)
    for (const id of ds) {
      const s = get(id)
      s.trips++; s.km += Number(w.distance_km) || 0; s.earned += (Number(w.price) || 0) / ds.length
    }
  }
  const sums = new Map<string, number>()
  for (const r of reviews) {
    if (from && new Date(r.created_at) < from) continue
    for (const id of r.driver_ids) {
      const s = get(id); s.reviews++; sums.set(id, (sums.get(id) ?? 0) + r.rating)
    }
  }
  for (const s of m.values()) s.rating = s.reviews ? (sums.get(s.id) ?? 0) / s.reviews : 0
  return [...m.values()].sort((a, b) => b.trips - a.trips || b.rating - a.rating || b.km - a.km)
}

/** All-time average client rating per employee */
export function useDriverRatings() {
  const { rows: reviews } = useTable('reviews')
  const res = new Map<string, { avg: number; count: number }>()
  for (const r of reviews) for (const id of r.driver_ids) {
    const x = res.get(id) ?? { avg: 0, count: 0 }
    x.avg = (x.avg * x.count + r.rating) / (x.count + 1); x.count++
    res.set(id, x)
  }
  return res
}

const MEDALS = ['🥇', '🥈', '🥉']

export default function HonorBoard() {
  const { rows: waybills } = useTable('waybills')
  const { rows: reviews } = useTable('reviews')
  const { byId } = useEmployees()
  const [kind, setKind] = useState<'week' | 'month'>('week')
  const scores = driverScores(waybills, reviews, rangeStart(kind)).filter(s => s.trips > 0 && byId.get(s.id))
  const top = scores.slice(0, 3)
  const rest = scores.slice(3, 10)

  return (
    <div className="card honor">
      <div className="row between">
        <h2 style={{ margin: 0 }}>🏆 Доска почёта</h2>
        <div className="tabs" style={{ margin: 0 }}>
          <button className={kind === 'week' ? 'on' : ''} onClick={() => setKind('week')}>Неделя</button>
          <button className={kind === 'month' ? 'on' : ''} onClick={() => setKind('month')}>Месяц</button>
        </div>
      </div>
      {top.length === 0 ? <div className="empty">Подтверждённых рейсов за {kind === 'week' ? 'эту неделю' : 'этот месяц'} пока нет</div> : (
        <>
          <div className="podium">
            {top.map((s, i) => {
              const e = byId.get(s.id)!
              return (
                <div key={s.id} className={`podium-place p${i + 1}`}>
                  <div className="medal">{MEDALS[i]}</div>
                  <Avatar e={e} lg />
                  <b>{e.nickname}</b>
                  <div className="muted small">{s.trips} {s.trips === 1 ? 'рейс' : s.trips < 5 ? 'рейса' : 'рейсов'} · {Math.round(s.km)} км</div>
                  <div className="small">{money(Math.round(s.earned))}{s.reviews > 0 && <> · <span className="gold">★ {s.rating.toFixed(1)}</span></>}</div>
                </div>
              )
            })}
          </div>
          {rest.length > 0 && (
            <table className="mt"><tbody>
              {rest.map((s, i) => (
                <tr key={s.id}>
                  <td className="muted" style={{ width: 30 }}>{i + 4}</td>
                  <td><b>{byId.get(s.id)!.nickname}</b></td>
                  <td>{s.trips} рейс.</td>
                  <td>{Math.round(s.km)} км</td>
                  <td>{money(Math.round(s.earned))}</td>
                  <td className="gold">{s.reviews ? `★ ${s.rating.toFixed(1)}` : ''}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </>
      )}
    </div>
  )
}
