// Client (customer) cabinet: place an order, follow its status.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { fmtDateTime, money, servicePrice } from '../lib/calc'
import { loadPlaces, type Place } from '../lib/wikimap'
import type { Order, OrderStatus } from '../lib/types'
import { ErrorBox, Field, Modal, PageHead, useAction } from '../components/ui'

export const orderStatus: Record<OrderStatus, { title: string; badge: string }> = {
  new: { title: 'Новый', badge: 'badge yellow' },
  accepted: { title: 'Принят', badge: 'badge blue' },
  in_progress: { title: 'В пути', badge: 'badge blue' },
  done: { title: 'Выполнен', badge: 'badge green' },
  rejected: { title: 'Отклонён', badge: 'badge red' },
  cancelled: { title: 'Отменён', badge: 'badge red' },
}
const STEPS: OrderStatus[] = ['new', 'accepted', 'in_progress', 'done']

export function ClientOrder() {
  const { client } = useAuth()
  const { rows: services } = useTable('services')
  const nav = useNavigate()
  const [places, setPlaces] = useState<Place[]>([])
  const [o, setO] = useState<Partial<Order>>({ cargo: '', from_label: '', to_label: '', weight_t: 0, distance_km: 0, modifiers: [], desired_time: '', comment: '' })
  const [editMe, setEditMe] = useState(false)
  const { busy, error, run } = useAction()
  useEffect(() => { loadPlaces().then(p => setPlaces(p.filter(x => x.polygon || x.kind !== 'Рыбалка'))) }, [])
  if (!client) return null

  const active = services.filter(s => s.active).sort((a, b) => a.sort - b.sort)
  const service = active.find(s => s.id === o.service_id)
  const estimate = service ? servicePrice(service, o.distance_km ?? 0, o.weight_t ?? 0, o.modifiers ?? []) : 0
  const set = (p: Partial<Order>) => setO({ ...o, ...p })

  const submit = () => run(async () => {
    if (!o.service_id) throw new Error('Выберите услугу')
    if (!o.from_label?.trim() || !o.to_label?.trim()) throw new Error('Укажите, откуда и куда везти')
    await db.insert('orders', { ...o, client_id: client.id, estimate, status: 'new' })
    nav('/my-orders')
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="truck">📦</div>
        <h1>Оформить заказ</h1>
        <div className="sub">Опишите, что и куда нужно доставить. Мы свяжемся с вами в ВК и подтвердим заказ.</div>
      </div>

      <div className="grid wb-grid">
        <div className="card stack">
          <h2>📇 Ваши данные</h2>
          <div><b>{client.nickname}</b>{client.full_name && <div className="muted">{client.full_name}</div>}</div>
          {client.vk_url && <a href={client.vk_url} target="_blank" rel="noreferrer">{client.vk_url}</a>}
          <div><button className="ghost" onClick={() => setEditMe(true)}>Изменить данные</button></div>
          <div className="muted small">По этим данным с вами свяжется менеджер.</div>
        </div>

        <div className="card stack">
          <h2>🚚 Заказ</h2>
          <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="Услуга" wide>
              <select value={o.service_id ?? ''} onChange={e => set({ service_id: e.target.value || null, modifiers: [] })}>
                <option value="">Выберите услугу…</option>
                {active.map(s => <option key={s.id} value={s.id}>{s.name} · {s.pricing === 'fixed' ? money(s.price) : `от ${money(s.min_price || s.base_price)}`}</option>)}
              </select>
            </Field>
            {service?.description && <div className="wide muted small">{service.description}</div>}
            <Field label="Откуда"><input list="gd-client-places" value={o.from_label} onChange={e => set({ from_label: e.target.value })} placeholder="Город, адрес" /></Field>
            <Field label="Куда"><input list="gd-client-places" value={o.to_label} onChange={e => set({ to_label: e.target.value })} placeholder="Город, адрес" /></Field>
            <datalist id="gd-client-places">{places.map(p => <option key={p.kind + p.name} value={p.name}>{p.kind}</option>)}</datalist>
            <Field label="Что везём" wide><input value={o.cargo} onChange={e => set({ cargo: e.target.value })} placeholder="Мебель, стройматериалы, посылка…" /></Field>
            {service?.pricing === 'dynamic' && <>
              <Field label="Примерное расстояние, км"><input type="number" min={0} value={o.distance_km} onChange={e => set({ distance_km: Number(e.target.value) })} /></Field>
              <Field label="Вес, т"><input type="number" min={0} step={0.1} value={o.weight_t} onChange={e => set({ weight_t: Number(e.target.value) })} /></Field>
            </>}
            {service && service.modifiers.length > 0 && (
              <div className="wide row">
                {service.modifiers.map(m => (
                  <label key={m.key} className="check">
                    <input type="checkbox" checked={o.modifiers?.includes(m.key) ?? false}
                      onChange={e => set({ modifiers: e.target.checked ? [...(o.modifiers ?? []), m.key] : (o.modifiers ?? []).filter(k => k !== m.key) })} />
                    {m.title}
                  </label>
                ))}
              </div>
            )}
            <Field label="Когда удобно"><input value={o.desired_time} onChange={e => set({ desired_time: e.target.value })} placeholder="Сегодня вечером, завтра в 18:00…" /></Field>
            <Field label="Комментарий"><input value={o.comment} onChange={e => set({ comment: e.target.value })} /></Field>
          </div>
          <div className="row between" style={{ marginTop: 6 }}>
            <div>
              <div className="muted small">Предварительная стоимость</div>
              <div className="price-big">{service ? money(estimate) : '—'}</div>
            </div>
            <button className="primary big" disabled={busy} onClick={submit}>Отправить заказ</button>
          </div>
          <ErrorBox error={error} />
          <div className="muted small">Итоговую цену подтвердит менеджер. <Link to="/prices">Все цены</Link></div>
        </div>
      </div>
      {editMe && <ClientDataModal onClose={() => setEditMe(false)} />}
    </div>
  )
}

function ClientDataModal({ onClose }: { onClose: () => void }) {
  const { client } = useAuth()
  const [c, setC] = useState({ nickname: client?.nickname ?? '', full_name: client?.full_name ?? '', vk_url: client?.vk_url ?? '' })
  const { busy, error, run } = useAction()
  return (
    <Modal title="Ваши данные" onClose={onClose}>
      <div className="form">
        <Field label="Игровой ник"><input value={c.nickname} onChange={e => setC({ ...c, nickname: e.target.value })} /></Field>
        <Field label="ФИО персонажа"><input value={c.full_name} onChange={e => setC({ ...c, full_name: e.target.value })} /></Field>
        <Field label="ВК для связи" wide><input value={c.vk_url} onChange={e => setC({ ...c, vk_url: e.target.value })} /></Field>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={() => run(async () => { await db.update('clients', client!.id, c); onClose() })}>Сохранить</button>
      </div>
    </Modal>
  )
}

export function MyOrders() {
  const { client } = useAuth()
  const { rows: orders } = useTable('orders')
  const { rows: services } = useTable('services')
  const { busy, error, run } = useAction()
  if (!client) return null
  const mine = orders.filter(o => o.client_id === client.id).sort((a, b) => b.number - a.number)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead title="Мои заказы" sub="Статус обновляется сам, как только компания возьмёт заказ в работу">
        <Link className="btn primary" to="/order">+ Новый заказ</Link>
      </PageHead>
      <ErrorBox error={error} />
      {mine.length === 0 && <div className="card empty">Заказов пока нет. <Link to="/order">Оформить первый</Link></div>}
      <div className="grid g2">
        {mine.map(o => {
          const st = orderStatus[o.status]
          const stepIdx = STEPS.indexOf(o.status)
          return (
            <div key={o.id} className="card lift order-card">
              <div className="row between">
                <h2 style={{ margin: 0 }}>Заказ №{o.number}</h2>
                <span className={st.badge}>{st.title}</span>
              </div>
              {stepIdx >= 0 && <div className="status-steps">{STEPS.map((s, i) => <span key={s} className={i <= stepIdx ? 'done' : ''}>{orderStatus[s].title}</span>)}</div>}
              <div><b>{o.from_label} → {o.to_label}</b></div>
              <div className="muted">{services.find(s => s.id === o.service_id)?.name ?? '—'}{o.cargo ? ` · ${o.cargo}` : ''}</div>
              <div className="row between">
                <span className="muted small">{fmtDateTime(o.created_at)}{o.desired_time ? ` · ${o.desired_time}` : ''}</span>
                <b className="pos">{money(o.estimate)}</b>
              </div>
              {o.staff_note && <div className="note small">💬 {o.staff_note}</div>}
              {o.status === 'new' && <div><button className="danger" disabled={busy} onClick={() => run(() => db.update('orders', o.id, { status: 'cancelled' }))}>Отменить заказ</button></div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
