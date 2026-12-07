// Client orders as seen by staff.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDateTime, money } from '../lib/calc'
import type { Order, OrderStatus } from '../lib/types'
import { ErrorBox, Field, Modal, PageHead, useAction, useEmployees } from '../components/ui'
import { orderStatus } from './ClientOrders'
import { Photo, useVehicles } from '../components/vehicles'

export default function Orders() {
  const { can, me } = useAuth()
  const { rows: orders } = useTable('orders')
  const { rows: clients } = useTable('clients')
  const { rows: services } = useTable('services')
  const { rows: waybills } = useTable('waybills')
  const { name } = useEmployees()
  const { typeOf, typePhoto } = useVehicles()
  const nav = useNavigate()
  const [status, setStatus] = useState<'' | 'open' | OrderStatus>('open')
  const [reject, setReject] = useState<Order | null>(null)
  const { busy, error, run } = useAction()
  const manage = can('orders')

  const isOpen = (s: OrderStatus) => s === 'new' || s === 'accepted' || s === 'in_progress'
  const list = orders
    .filter(o => !status || (status === 'open' ? isOpen(o.status) : o.status === status))
    .sort((a, b) => b.number - a.number)
  const newCount = orders.filter(o => o.status === 'new').length

  const accept = (o: Order) => run(async () => {
    await db.update('orders', o.id, { status: 'accepted', assigned_to: me?.id ?? null })
    await log(me, 'order_accepted', `№${o.number}`)
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead title={<>Заказы клиентов {newCount > 0 && <span className="badge yellow live">{newCount} новых</span>}</>}
        sub={manage ? 'Принимайте заказы и делайте из них путевые листы' : 'Заказы клиентов компании'}>
        <select style={{ width: 'auto' }} value={status} onChange={e => setStatus(e.target.value as typeof status)}>
          <option value="open">Активные</option>
          <option value="">Все</option>
          {Object.entries(orderStatus).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}
        </select>
      </PageHead>
      <ErrorBox error={error} />
      {list.length === 0 && <div className="card empty">Заказов нет</div>}
      <div className="grid g2">
        {list.map(o => {
          const c = clients.find(x => x.id === o.client_id)
          const st = orderStatus[o.status]
          const wb = waybills.find(w => w.id === o.waybill_id)
          return (
            <div key={o.id} className="card lift order-card" style={o.status === 'new' ? { borderColor: 'rgba(255,200,87,.4)' } : undefined}>
              <div className="row between">
                <h2 style={{ margin: 0 }}>№{o.number} · {o.from_label} → {o.to_label}</h2>
                <span className={st.badge}>{st.title}</span>
              </div>
              <div className="muted">{services.find(s => s.id === o.service_id)?.name ?? '—'}{o.cargo ? ` · ${o.cargo}` : ''}{o.weight_t ? ` · ${o.weight_t} т` : ''}{o.distance_km ? ` · ~${o.distance_km} км` : ''}</div>
              {o.vehicle_type_id && (
                <div className="row nowrap">
                  <Photo small src={typePhoto(o.vehicle_type_id)} alt="" />
                  <span>{typeOf(o.vehicle_type_id)?.icon} <b>{typeOf(o.vehicle_type_id)?.name ?? 'Транспорт'}</b> × {o.vehicles ?? 1}</span>
                </div>
              )}
              <div className="row between">
                <div>
                  👤 <b>{c?.nickname ?? '—'}</b>{c?.full_name ? <span className="muted"> · {c.full_name}</span> : null}
                  {c?.vk_url && <> · <a href={c.vk_url} target="_blank" rel="noreferrer">ВК</a></>}
                </div>
                <b className="pos">{money(o.estimate)}</b>
              </div>
              {(o.desired_time || o.comment) && <div className="small">{o.desired_time && <>🕑 {o.desired_time} </>}{o.comment && <span className="muted">💬 {o.comment}</span>}</div>}
              <div className="muted small">Создан {fmtDateTime(o.created_at)}{o.assigned_to ? ` · ведёт ${name(o.assigned_to)}` : ''}</div>
              {o.staff_note && <div className="note small">Ответ клиенту: {o.staff_note}</div>}
              {manage && (
                <div className="row">
                  {o.status === 'new' && <button className="primary" disabled={busy} onClick={() => accept(o)}>✅ Принять</button>}
                  {(o.status === 'new' || o.status === 'accepted') && !wb &&
                    <button disabled={busy} onClick={() => nav(`/waybills/new?order=${o.id}`)}>🗺️ Создать путевой лист</button>}
                  {isOpen(o.status) && <button className="danger" disabled={busy} onClick={() => setReject(o)}>Отклонить</button>}
                </div>
              )}
              {wb && <Link to={`/waybills/${wb.id}`}>Путевой лист №{wb.number} →</Link>}
            </div>
          )
        })}
      </div>
      {reject && <RejectModal order={reject} onClose={() => setReject(null)} />}
    </div>
  )
}

function RejectModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const { me } = useAuth()
  const [note, setNote] = useState('')
  const { busy, error, run } = useAction()
  return (
    <Modal title={`Отклонить заказ №${order.number}`} onClose={onClose}>
      <Field label="Причина (клиент её увидит)"><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="danger" disabled={busy} onClick={() => run(async () => {
          await db.update('orders', order.id, { status: 'rejected', staff_note: note })
          await log(me, 'order_rejected', `№${order.number}`)
          onClose()
        })}>Отклонить</button>
      </div>
    </Modal>
  )
}
