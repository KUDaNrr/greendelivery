// Client (customer) cabinet: place an order, follow its status.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { ReviewForm, Stars } from './Reviews'
import { db, useTable } from '../lib/store'
import { fmtDateTime, money, routeKm, servicePrice } from '../lib/calc'
import { loadPlaces, placeName, type Place } from '../lib/wikimap'
import { buildRoute } from '../lib/roads'
import type { Order, OrderStatus, Point } from '../lib/types'
import { ErrorBox, Field, Modal, PageHead, useAction } from '../components/ui'
import MapView from '../components/MapView'
import { TypeCard, useVehicles } from '../components/vehicles'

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
  const { rows: company } = useTable('company_info')
  const { types, modelsOf, typePhoto } = useVehicles()
  const nav = useNavigate()
  const [places, setPlaces] = useState<Place[]>([])
  const [o, setO] = useState<Partial<Order>>({
    cargo: '', from_label: '', to_label: '', weight_t: 0, distance_km: 0, modifiers: [], desired_time: '', comment: '',
    stops: [], route: [], vehicle_type_id: null, vehicles: 1,
  })
  const [editMe, setEditMe] = useState(false)
  const { busy, error, run } = useAction()
  useEffect(() => { loadPlaces().then(p => setPlaces(p.filter(x => x.polygon || x.kind !== 'Рыбалка'))) }, [])
  if (!client) return null

  const kmPerPx = company[0]?.settings?.km_per_px ?? 0.01
  const active = services.filter(s => s.active).sort((a, b) => a.sort - b.sort)
  const service = active.find(s => s.id === o.service_id)
  const vtype = types.find(t => t.id === o.vehicle_type_id)
  const servicePart = service ? servicePrice(service, o.distance_km ?? 0, o.weight_t ?? 0, o.modifiers ?? []) : 0
  const callPart = (vtype?.call_price ?? 0) * (o.vehicles ?? 1)
  const estimate = servicePart + callPart
  const set = (p: Partial<Order>) => setO(prev => ({ ...prev, ...p }))

  const setStops = (stops: Point[]) => {
    const route = buildRoute(stops)
    set({
      stops, route, distance_km: stops.length > 1 ? routeKm(route, kmPerPx) : 0,
      from_label: stops[0] ? placeName(stops[0], places) : '',
      to_label: stops.length > 1 ? placeName(stops[stops.length - 1], places) : '',
    })
  }

  const submit = () => run(async () => {
    if (!o.service_id) throw new Error('Выберите услугу')
    if ((o.stops?.length ?? 0) < 2 && (!o.from_label?.trim() || !o.to_label?.trim())) throw new Error('Отметьте на карте, откуда и куда везти')
    await db.insert('orders', { ...o, client_id: client.id, estimate, status: 'new' })
    nav('/my-orders')
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="truck">📦</div>
        <h1>Оформить заказ</h1>
        <div className="sub">Отметьте на карте, откуда и куда везти, выберите транспорт. Мы свяжемся с вами в ВК и подтвердим заказ.</div>
      </div>

      <div className="card stack">
        <div className="row between">
          <h2>🗺️ 1. Маршрут</h2>
          {(o.stops?.length ?? 0) > 1 && <span className="badge green">≈ {o.distance_km} км по дорогам</span>}
        </div>
        <MapView stops={o.stops ?? []} route={o.route ?? []} places={places} editable onStopsChange={setStops} height={460} />
        <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Field label="🟢 Откуда"><input list="gd-client-places" value={o.from_label} onChange={e => set({ from_label: e.target.value })} placeholder="Точка А на карте или адрес" /></Field>
          <Field label="🔴 Куда"><input list="gd-client-places" value={o.to_label} onChange={e => set({ to_label: e.target.value })} placeholder="Точка Б на карте или адрес" /></Field>
          <datalist id="gd-client-places">{places.map(p => <option key={p.kind + p.name} value={p.name}>{p.kind}</option>)}</datalist>
        </div>
      </div>

      <div className="card stack">
        <div className="row between">
          <h2>🚛 2. Транспорт</h2>
          <label className="row nowrap small">Машин:
            <input type="number" min={1} max={10} value={o.vehicles ?? 1} style={{ width: 70 }}
              onChange={e => set({ vehicles: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} />
          </label>
        </div>
        <div className="vh-types">
          {types.map(t => (
            <TypeCard key={t.id} t={t} photo={typePhoto(t.id)} models={modelsOf(t.id)} selected={o.vehicle_type_id === t.id}
              onClick={() => set({ vehicle_type_id: o.vehicle_type_id === t.id ? null : t.id })} />
          ))}
        </div>
        <div className="muted small">Не знаете, что выбрать? Оставьте пустым, менеджер подберёт транспорт сам.</div>
      </div>

      <div className="grid wb-grid">
        <div className="card stack">
          <h2>📦 3. Заказ</h2>
          <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="Услуга" wide>
              <select value={o.service_id ?? ''} onChange={e => set({ service_id: e.target.value || null, modifiers: [] })}>
                <option value="">Выберите услугу…</option>
                {active.map(s => <option key={s.id} value={s.id}>{s.name} · {s.pricing === 'fixed' ? money(s.price) : `от ${money(s.min_price || s.base_price)}`}</option>)}
              </select>
            </Field>
            {service?.description && <div className="wide muted small">{service.description}</div>}
            <Field label="Что везём" wide><input value={o.cargo} onChange={e => set({ cargo: e.target.value })} placeholder="Мебель, стройматериалы, посылка…" /></Field>
            <Field label="Вес, т"><input type="number" min={0} step={0.1} value={o.weight_t} onChange={e => set({ weight_t: Number(e.target.value) })} /></Field>
            <Field label="Расстояние, км"><input type="number" min={0} value={o.distance_km} onChange={e => set({ distance_km: Number(e.target.value) })} title="Считается по маршруту на карте" /></Field>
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
        </div>

        <div className="stack">
          <div className="card stack">
            <h2>💳 Стоимость</h2>
            <div className="price-lines">
              <div><span>Услуга{service ? `: ${service.name}` : ''}</span><b>{service ? money(servicePart) : '—'}</b></div>
              <div><span>Подача{vtype ? `: ${vtype.name} × ${o.vehicles}` : ''}</span><b>{vtype ? money(callPart) : '—'}</b></div>
            </div>
            <div className="row between">
              <div>
                <div className="muted small">Предварительно</div>
                <div className="price-big">{service ? money(estimate) : '—'}</div>
              </div>
              <button className="primary big" disabled={busy} onClick={submit}>Отправить заказ</button>
            </div>
            <ErrorBox error={error} />
            <div className="muted small">Итоговую цену подтвердит менеджер. <Link to="/prices">Все цены</Link></div>
          </div>
          <div className="card stack">
            <h2>📇 Ваши данные</h2>
            <div><b>{client.nickname}</b>{client.full_name && <div className="muted">{client.full_name}</div>}</div>
            {client.vk_url && <a href={client.vk_url} target="_blank" rel="noreferrer">{client.vk_url}</a>}
            <div><button className="ghost" onClick={() => setEditMe(true)}>Изменить данные</button></div>
          </div>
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
  const { typeOf } = useVehicles()
  const { rows: reviews } = useTable('reviews')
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
              <div className="muted">
                {services.find(s => s.id === o.service_id)?.name ?? '—'}{o.cargo ? ` · ${o.cargo}` : ''}
                {typeOf(o.vehicle_type_id) && ` · ${typeOf(o.vehicle_type_id)!.icon} ${typeOf(o.vehicle_type_id)!.name}${o.vehicles > 1 ? ` × ${o.vehicles}` : ''}`}
                {o.distance_km > 0 && ` · ≈ ${o.distance_km} км`}
              </div>
              <div className="row between">
                <span className="muted small">{fmtDateTime(o.created_at)}{o.desired_time ? ` · ${o.desired_time}` : ''}</span>
                <b className="pos">{money(o.estimate)}</b>
              </div>
              {o.staff_note && <div className="note small">💬 {o.staff_note}</div>}
              {o.status === 'done' && (() => {
                const r = reviews.find(x => x.order_id === o.id)
                return r
                  ? <div className="row small"><span className="muted">Ваш отзыв:</span><Stars value={r.rating} /><Link to="/reviews">все отзывы</Link></div>
                  : <ReviewForm order={o} />
              })()}
              {o.status === 'new' && <div><button className="danger" disabled={busy} onClick={() => run(() => db.update('orders', o.id, { status: 'cancelled' }))}>Отменить заказ</button></div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
