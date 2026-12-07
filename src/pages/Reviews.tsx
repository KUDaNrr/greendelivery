// Client reviews: public list with average rating; leadership can delete. Also the review form for clients.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDateTime } from '../lib/calc'
import type { Order, Review } from '../lib/types'
import { ErrorBox, PageHead, useAction } from '../components/ui'

export function Stars({ value, onChange, size = 18 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  return (
    <span className={'stars' + (onChange ? ' edit' : '')} style={{ fontSize: size }} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} className={i <= Math.round(shown) ? 'on' : ''}
          onMouseEnter={onChange ? () => setHover(i) : undefined} onClick={onChange ? () => onChange(i) : undefined}>★</span>
      ))}
    </span>
  )
}

export const avgRating = (rs: Review[]) => (rs.length ? rs.reduce((a, r) => a + r.rating, 0) / rs.length : 0)

/** Review form under a completed order in the client's cabinet */
export function ReviewForm({ order }: { order: Order }) {
  const { client } = useAuth()
  const { rows: waybills } = useTable('waybills')
  const { rows: employees } = useTable('employees')
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()
  const send = () => run(async () => {
    if (!rating) throw new Error('Поставьте оценку от 1 до 5 звёзд')
    // The server fills author, drivers and route itself; this is for the demo mode
    const w = waybills.find(x => x.id === order.waybill_id)
    const ids = [...new Set((w?.crew?.length ? w.crew.map(c => c.driver_id) : [w?.driver_id]).filter((x): x is string => !!x))]
    await db.insert('reviews', {
      order_id: order.id, rating, text: text.trim(), client_id: order.client_id, author_name: client?.nickname ?? '',
      route: `${order.from_label} → ${order.to_label}`, driver_ids: ids,
      driver_names: ids.map(id => employees.find(e => e.id === id)?.nickname ?? '').filter(Boolean),
    })
  })
  return (
    <div className="review-form stack">
      <b>Как всё прошло? Оцените водителя</b>
      <Stars value={rating} onChange={setRating} size={28} />
      <textarea rows={2} placeholder="Пара слов о поездке (необязательно)" value={text} maxLength={2000} onChange={e => setText(e.target.value)} />
      <ErrorBox error={error} />
      <div><button className="primary" disabled={busy} onClick={send}>Оставить отзыв</button></div>
    </div>
  )
}

export default function Reviews() {
  const { can, me } = useAuth()
  const { rows } = useTable('reviews')
  const [stars, setStars] = useState(0)
  const [confirm, setConfirm] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const canDelete = can('company')
  const all = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const list = stars ? all.filter(r => r.rating === stars) : all
  const avg = avgRating(all)
  const count = (n: number) => all.filter(r => r.rating === n).length

  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead title="Отзывы клиентов" sub="Оценки клиентов после выполненных заказов" />
      <ErrorBox error={error} />
      <div className="grid g2" style={{ alignItems: 'stretch' }}>
        <div className="card stack" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div className="review-avg">{all.length ? avg.toFixed(1) : '—'}</div>
          <Stars value={avg} size={26} />
          <div className="muted">{all.length ? `${all.length} ${plural(all.length)}` : 'Отзывов пока нет'}</div>
        </div>
        <div className="card stack" style={{ gap: 6 }}>
          {[5, 4, 3, 2, 1].map(n => (
            <button key={n} className={'review-bar' + (stars === n ? ' on' : '')} onClick={() => setStars(stars === n ? 0 : n)}>
              <span className="nowrap">{n} ★</span>
              <span className="bar"><i style={{ width: `${all.length ? (count(n) / all.length) * 100 : 0}%` }} /></span>
              <span className="muted nowrap" style={{ width: 28, textAlign: 'right' }}>{count(n)}</span>
            </button>
          ))}
          {stars > 0 && <button className="ghost small" onClick={() => setStars(0)}>Показать все</button>}
        </div>
      </div>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        {list.map(r => (
          <div key={r.id} className="card lift stack review">
            <div className="row between nowrap">
              <Stars value={r.rating} />
              <span className="muted small">{fmtDateTime(r.created_at)}</span>
            </div>
            {r.text ? <div style={{ whiteSpace: 'pre-wrap' }}>{r.text}</div> : <div className="muted">Без комментария</div>}
            <div className="muted small">
              👤 {r.author_name || 'Клиент'}{r.route ? ` · 🗺️ ${r.route}` : ''}
              {r.driver_names.length > 0 && <> · 🚚 {r.driver_names.join(', ')}</>}
            </div>
            {canDelete && (
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                {confirm === r.id ? <>
                  <span className="small">Удалить отзыв?</span>
                  <button className="danger" disabled={busy} onClick={() => run(async () => {
                    await db.remove('reviews', r.id)
                    await log(me, 'review_deleted', `${r.rating}★ ${r.author_name}`)
                    setConfirm(null)
                  })}>Да</button>
                  <button className="ghost" onClick={() => setConfirm(null)}>Нет</button>
                </> : <button className="ghost small" onClick={() => setConfirm(r.id)}>🗑 Удалить</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {all.length > 0 && list.length === 0 && <div className="empty">Нет отзывов с такой оценкой</div>}
    </div>
  )
}

function plural(n: number) {
  const a = n % 10, b = n % 100
  return a === 1 && b !== 11 ? 'отзыв' : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 'отзыва' : 'отзывов'
}
