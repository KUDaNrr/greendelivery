import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { approveWaybill, log, syncOrder } from '../lib/actions'
import { fmtDateTime, money, routeKm, servicePrice, statusTitle, waybillBonus } from '../lib/calc'
import { loadPlaces, type Place } from '../lib/wikimap'
import type { Point, Waybill } from '../lib/types'
import MapView from '../components/MapView'
import { EmployeeSelect, ErrorBox, Field, useAction, useEmployees } from '../components/ui'
import { statusBadge } from './Waybills'

const blank = (driverId: string | null): Partial<Waybill> => ({
  cargo: '', client: '', service_id: null, from_label: '', to_label: '', route: [], distance_km: 0,
  weight_t: 0, modifiers: [], price: 0, vehicle: '', driver_id: driverId, status: 'planned', bonus: 0, notes: '',
})

export default function WaybillEdit() {
  const { id } = useParams()
  const nav = useNavigate()
  const { me, can } = useAuth()
  const { rows: waybills, loaded } = useTable('waybills')
  const { rows: services } = useTable('services')
  const { rows: company } = useTable('company_info')
  const { rows: rules } = useTable('bonus_rules')
  const { rows: orders } = useTable('orders')
  const { rows: clients } = useTable('clients')
  const [params] = useSearchParams()
  const orderId = id === 'new' ? params.get('order') : null
  const order = orders.find(o => o.id === orderId)
  const [prefilled, setPrefilled] = useState(false)
  const { name } = useEmployees()
  const [places, setPlaces] = useState<Place[]>([])
  const [w, setW] = useState<Partial<Waybill> | null>(id === 'new' ? blank(me?.id ?? null) : null)
  const [manualPrice, setManualPrice] = useState(false)
  const { busy, error, run } = useAction()
  const kmPerPx = company[0]?.settings?.km_per_px ?? 0.01
  const manager = can('waybills')
  const isNew = id === 'new'
  const saved = waybills.find(x => x.id === id)

  useEffect(() => { loadPlaces().then(setPlaces) }, [])
  useEffect(() => { if (!isNew && saved) setW(saved) }, [isNew, saved])
  useEffect(() => {
    if (!order || prefilled) return
    const c = clients.find(x => x.id === order.client_id)
    setPrefilled(true)
    setW(prev => ({
      ...prev!, cargo: order.cargo, service_id: order.service_id, from_label: order.from_label, to_label: order.to_label,
      weight_t: order.weight_t, modifiers: order.modifiers, distance_km: order.distance_km,
      client: c ? `${c.nickname}${c.vk_url ? ' (' + c.vk_url + ')' : ''}` : '',
      notes: [order.desired_time && `Желаемое время: ${order.desired_time}`, order.comment].filter(Boolean).join('\n'),
    }))
  }, [order, clients, prefilled])

  const service = services.find(s => s.id === w?.service_id)
  const autoPrice = useMemo(() => service && w ? servicePrice(service, w.distance_km ?? 0, w.weight_t ?? 0, w.modifiers ?? []) : null,
    [service, w])

  if (!w) return <div className="empty">{loaded ? 'Путевой лист не найден' : 'Загрузка…'}</div>

  const mineOrCreated = w.driver_id === me?.id || w.created_by === me?.id
  const editable = isNew || ((manager || mineOrCreated) && (w.status === 'planned' || w.status === 'in_progress'))
  const set = (patch: Partial<Waybill>) => setW(prev => {
    const next = { ...prev!, ...patch }
    if (patch.route) next.distance_km = routeKm(patch.route, kmPerPx)
    return next
  })
  const price = autoPrice !== null && !manualPrice ? autoPrice : w.price ?? 0

  const pickPlace = (which: 'from' | 'to', placeName: string) => {
    const p = places.find(x => x.name === placeName)
    const route = [...(w.route ?? [])]
    if (p) {
      if (which === 'from') { if (route.length) route[0] = p.point; else route.push(p.point) }
      else { if (route.length >= 2) route[route.length - 1] = p.point; else route.push(p.point) }
    }
    set({ [which === 'from' ? 'from_label' : 'to_label']: placeName, route })
  }

  const payload = (): Partial<Waybill> => ({
    cargo: w.cargo, client: w.client, service_id: w.service_id, from_label: w.from_label, to_label: w.to_label,
    route: w.route, distance_km: w.distance_km, weight_t: w.weight_t, modifiers: w.modifiers, price,
    vehicle: w.vehicle, notes: w.notes, ...(manager || isNew ? { driver_id: w.driver_id } : {}),
  })

  const save = () => run(async () => {
    if (isNew) {
      const r = await db.insert('waybills', { ...payload(), status: 'planned', bonus: 0, created_by: me!.id })
      await log(me, 'waybill_created', `№${r.number}`, r.driver_id)
      if (order) {
        try {
          await db.update('orders', order.id, { waybill_id: r.id, status: 'accepted', assigned_to: order.assigned_to ?? me!.id })
        } catch (e) { console.warn('order link', e) }
      }
      nav(`/waybills/${r.id}`, { replace: true })
    } else {
      await db.update('waybills', w.id!, payload())
    }
  })
  const setStatus = (status: Waybill['status'], action: string) => run(async () => {
    const now = new Date().toISOString()
    const patch: Partial<Waybill> = { ...payload(), status }
    if (status === 'in_progress') patch.started_at = now
    if (status === 'done') patch.finished_at = now
    await db.update('waybills', w.id!, patch)
    await log(me, action, `№${w.number}`, w.driver_id)
    if (status === 'in_progress' || status === 'done') await syncOrder(w.id!, 'in_progress')
  })
  const approve = () => run(async () => {
    await db.update('waybills', w.id!, payload())
    await approveWaybill({ ...(w as Waybill), price }, rules, me!)
  })
  const remove = () => run(async () => { await db.remove('waybills', w.id!); nav('/waybills') })

  const bonusPreview = waybillBonus({ distance_km: w.distance_km ?? 0, price }, rules)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between">
        <div className="row">
          <Link to="/waybills">← Путевые листы</Link>
          <h1>{isNew ? 'Новый путевой лист' : `Путевой лист №${w.number}`}</h1>
          {order && <span className="badge blue">по заказу №{order.number}</span>}
          {!isNew && <span className={statusBadge[w.status!]}>{statusTitle[w.status!]}</span>}
        </div>
        <div className="row">
          {editable && <button className="primary" disabled={busy} onClick={save}>{isNew ? 'Создать' : 'Сохранить'}</button>}
          {!isNew && w.status === 'planned' && (manager || mineOrCreated) && <button disabled={busy} onClick={() => setStatus('in_progress', 'waybill_started')}>🚚 Выехать</button>}
          {!isNew && w.status === 'in_progress' && (manager || mineOrCreated) && <button disabled={busy} onClick={() => setStatus('done', 'waybill_done')}>🏁 Завершить рейс</button>}
          {!isNew && w.status === 'done' && manager && <button className="primary" disabled={busy} onClick={approve}>✅ Подтвердить и начислить премию</button>}
          {!isNew && ['planned', 'in_progress', 'done'].includes(w.status!) && (manager || (mineOrCreated && w.status === 'planned')) &&
            <button className="danger" disabled={busy} onClick={() => setStatus('cancelled', 'waybill_cancelled')}>Отменить</button>}
          {!isNew && manager && <button className="ghost" disabled={busy} onClick={remove}>Удалить</button>}
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="grid wb-grid">
        <div className="card stack">
          <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="Откуда" wide><PlaceInput value={w.from_label ?? ''} places={places} disabled={!editable} onChange={v => pickPlace('from', v)} /></Field>
            <Field label="Куда" wide><PlaceInput value={w.to_label ?? ''} places={places} disabled={!editable} onChange={v => pickPlace('to', v)} /></Field>
            <Field label="Груз" wide><input disabled={!editable} value={w.cargo ?? ''} onChange={e => set({ cargo: e.target.value })} placeholder="Мебель, стройматериалы…" /></Field>
            <Field label="Клиент"><input disabled={!editable} value={w.client ?? ''} onChange={e => set({ client: e.target.value })} placeholder="Ник или организация" /></Field>
            <Field label="Вес, т"><input disabled={!editable} type="number" min={0} step={0.1} value={w.weight_t ?? 0} onChange={e => set({ weight_t: Number(e.target.value) })} /></Field>
            <Field label="Водитель">
              {editable && (manager || isNew) ? <EmployeeSelect value={w.driver_id ?? null} onChange={v => set({ driver_id: v })} /> : <input disabled value={name(w.driver_id)} />}
            </Field>
            <Field label="Транспорт"><input disabled={!editable} value={w.vehicle ?? ''} onChange={e => set({ vehicle: e.target.value })} placeholder="ГАЗель, КамАЗ…" /></Field>
            <Field label="Услуга" wide>
              <select disabled={!editable} value={w.service_id ?? ''} onChange={e => set({ service_id: e.target.value || null, modifiers: [] })}>
                <option value="">— без услуги —</option>
                {services.filter(s => s.active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            {service && service.modifiers.length > 0 && (
              <div className="wide row">
                {service.modifiers.map(m => (
                  <label key={m.key} className="check">
                    <input type="checkbox" disabled={!editable} checked={w.modifiers?.includes(m.key) ?? false}
                      onChange={e => set({ modifiers: e.target.checked ? [...(w.modifiers ?? []), m.key] : (w.modifiers ?? []).filter(k => k !== m.key) })} />
                    {m.title} ×{m.factor}
                  </label>
                ))}
              </div>
            )}
            <Field label="Расстояние, км"><input disabled value={w.distance_km ?? 0} /></Field>
            <Field label="Стоимость, ₽">
              <input type="number" disabled={!editable || (autoPrice !== null && !manualPrice)} value={price}
                onChange={e => set({ price: Number(e.target.value) })} />
            </Field>
            {autoPrice !== null && editable && manager && (
              <label className="check wide small"><input type="checkbox" checked={manualPrice} onChange={e => { setManualPrice(e.target.checked); set({ price: autoPrice }) }} /> Указать цену вручную</label>
            )}
            <Field label="Примечание" wide><textarea disabled={!editable} rows={2} value={w.notes ?? ''} onChange={e => set({ notes: e.target.value })} /></Field>
          </div>
          <div className="small muted stack" style={{ gap: 4 }}>
            {w.status === 'approved'
              ? <div>Премия водителю: <b className="pos">{money(w.bonus ?? 0)}</b></div>
              : <div>Премия после подтверждения: <b>{money(bonusPreview)}</b></div>}
            {!isNew && <>
              <div>Создан: {fmtDateTime(w.created_at)} ({name(w.created_by)})</div>
              {w.started_at && <div>Выезд: {fmtDateTime(w.started_at)}</div>}
              {w.finished_at && <div>Завершён: {fmtDateTime(w.finished_at)}</div>}
              {w.approved_at && <div>Подтвердил: {name(w.approved_by)}, {fmtDateTime(w.approved_at)}</div>}
            </>}
          </div>
        </div>

        <div className="stack">
          <MapView route={w.route ?? []} places={places} editable={editable} onChange={route => set({ route })} />
          {editable && (
            <div className="row between small muted">
              <span>Клик по карте добавляет точку маршрута, правый клик по точке удаляет её. Синие точки — места из вики.</span>
              <span className="row">
                <button className="ghost" disabled={!w.route?.length} onClick={() => set({ route: (w.route ?? []).slice(0, -1) })}>↶ Убрать последнюю</button>
                <button className="ghost" disabled={!w.route?.length} onClick={() => set({ route: [] as Point[] })}>Очистить</button>
              </span>
            </div>
          )}
          {places.length === 0 && <div className="muted small">Названия мест с вики не загрузились, карта работает без них.</div>}
        </div>
      </div>
    </div>
  )
}

function PlaceInput({ value, places, onChange, disabled }: { value: string; places: Place[]; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <>
      <input list="gd-places" disabled={disabled} value={value} onChange={e => onChange(e.target.value)} placeholder="Город или место с карты" />
      <datalist id="gd-places">
        {places.map(p => <option key={p.kind + p.name} value={p.name}>{p.kind}{p.address ? ' · ' + p.address : ''}</option>)}
      </datalist>
    </>
  )
}
