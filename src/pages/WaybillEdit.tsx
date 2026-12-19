import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { approveWaybill, log, syncOrder } from '../lib/actions'
import { callTotal, crewOf, crewType, driversOf, fmtDateTime, money, servicePrice, statusTitle, waybillBonus } from '../lib/calc'
import { isGenericLabel, loadPlaces, placeName, type Place } from '../lib/wikimap'
import { buildRoute } from '../lib/roads'
import type { CrewMember, Point, Waybill } from '../lib/types'
import MapView from '../components/MapView'
import { EmployeeSelect, ErrorBox, Field, useAction, useEmployees } from '../components/ui'
import { Photo, useVehicles } from '../components/vehicles'
import { statusBadge } from './Waybills'
import type { WaybillDoc } from '../lib/waybillDoc'
import { supabase } from '../lib/backend'
import { sendWaybillToVk } from '../lib/vkWaybill'
import { signWaybill, useSignatures } from '../components/Signatures'
import type { VkNotify } from '../components/VkNotifySettings'

const blank = (driverId: string | null): Partial<Waybill> => ({
  cargo: '', client: '', service_id: null, from_label: '', to_label: '', route: [], stops: [], distance_km: 0,
  weight_t: 0, modifiers: [], price: 0, call_total: 0, vehicle: '', driver_id: driverId, status: 'planned', bonus: 0, notes: '',
  crew: [{ driver_id: driverId, vehicle_id: null, type_id: null }],
})

export default function WaybillEdit() {
  const { id } = useParams()
  const nav = useNavigate()
  const { me, can } = useAuth()
  const { rows: waybills, loaded } = useTable('waybills')
  const { rows: services } = useTable('services')
  const { rows: rules } = useTable('bonus_rules')
  const { rows: orders } = useTable('orders')
  const { rows: clients } = useTable('clients')
  const { rows: fleet } = useTable('fleet')
  const { rows: company } = useTable('company_info')
  const { types, models, typeOf, modelOf } = useVehicles()
  const [params] = useSearchParams()
  const orderId = id === 'new' ? params.get('order') : null
  const order = orders.find(o => o.id === orderId)
  const [prefilled, setPrefilled] = useState(false)
  const { name } = useEmployees()
  const [places, setPlaces] = useState<Place[]>([])
  const [w, setW] = useState<Partial<Waybill> | null>(id === 'new' ? blank(me?.id ?? null) : null)
  const [manualPrice, setManualPrice] = useState(false)
  const { busy, error, run } = useAction()
  const sigs = useSignatures()
  const [vkNote, setVkNote] = useState('')
  const manager = can('waybills')
  const isNew = id === 'new'
  const saved = waybills.find(x => x.id === id)

  useEffect(() => { loadPlaces().then(setPlaces) }, [])
  // Labels saved without the wiki ("Точка на карте" or empty) get a real address once places are known
  useEffect(() => {
    if (!places.length || !w) return
    const st = w.stops ?? []
    const from = isGenericLabel(w.from_label) && st[0] ? placeName(st[0], places) : ''
    const to = isGenericLabel(w.to_label) && st.length > 1 ? placeName(st[st.length - 1], places) : ''
    if (from || to) setW(prev => prev && ({ ...prev, ...(from ? { from_label: from } : {}), ...(to ? { to_label: to } : {}) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, w?.id])
  useEffect(() => { if (!isNew && saved) setW({ ...saved, crew: crewOf(saved) }) }, [isNew, saved])
  useEffect(() => {
    if (!order || prefilled) return
    const c = clients.find(x => x.id === order.client_id)
    setPrefilled(true)
    const n = Math.max(1, order.vehicles ?? 1)
    setW(prev => ({
      ...prev!, cargo: order.cargo, service_id: order.service_id, from_label: order.from_label, to_label: order.to_label,
      weight_t: order.weight_t, modifiers: order.modifiers, distance_km: order.distance_km,
      stops: order.stops ?? [], route: order.route ?? [],
      crew: Array.from({ length: n }, (_, i) => ({ driver_id: i === 0 ? me?.id ?? null : null, vehicle_id: null, type_id: order.vehicle_type_id ?? null })),
      client: c ? `${c.nickname}${c.vk_url ? ' (' + c.vk_url + ')' : ''}` : '',
      notes: [order.desired_time && `Желаемое время: ${order.desired_time}`, order.comment].filter(Boolean).join('\n'),
    }))
  }, [order, clients, prefilled, me])

  const service = services.find(s => s.id === w?.service_id)
  const crew = w?.crew ?? []
  const calls = callTotal(crew, types, fleet, models)
  const autoPrice = useMemo(() => service && w ? servicePrice(service, w.distance_km ?? 0, w.weight_t ?? 0, w.modifiers ?? []) + calls : null,
    [service, w, calls])

  if (!w) return <div className="empty">{loaded ? 'Путевой лист не найден' : 'Загрузка…'}</div>

  const drivers = driversOf({ crew, driver_id: w.driver_id ?? null })
  const mineOrCreated = drivers.includes(me?.id ?? '') || w.created_by === me?.id
  const signedIds = new Set((saved?.driver_signs ?? w.driver_signs ?? []).map(x => x.id))
  const iAmDriver = !!me && drivers.includes(me.id)
  const canSign = !isNew && iAmDriver && !signedIds.has(me!.id) && w.status !== 'cancelled'
  const open = w.status === 'planned' || w.status === 'in_progress'
  const editable = isNew || ((manager || mineOrCreated) && open)
  const crewEditable = isNew || ((manager || w.created_by === me?.id) && open)
  const set = (patch: Partial<Waybill>) => setW(prev => ({ ...prev!, ...patch }))
  const price = autoPrice !== null && !manualPrice ? autoPrice : w.price ?? 0

  const setStops = (stops: Point[]) => {
    const route = buildRoute(stops)
    set({
      stops, route, distance_km: 0,
      from_label: stops[0] ? placeName(stops[0], places) || (isGenericLabel(w.from_label) ? '' : w.from_label) : w.from_label,
      to_label: stops.length > 1 ? placeName(stops[stops.length - 1], places) || (isGenericLabel(w.to_label) ? '' : w.to_label) : w.to_label,
    })
  }
  const setCrew = (next: CrewMember[]) => set({ crew: next })
  const updMember = (i: number, patch: Partial<CrewMember>) => setCrew(crew.map((c, j) => (j === i ? { ...c, ...patch } : c)))

  const vehicleTitle = (vid: string | null) => {
    const v = fleet.find(f => f.id === vid)
    if (!v) return ''
    return `${modelOf(v.model_id)?.name ?? 'Машина'}${v.plate ? ` (${v.plate})` : ''}`
  }
  const crewSummary = (c: CrewMember[]) => c.map(m => vehicleTitle(m.vehicle_id) || typeOf(m.type_id)?.name || '').filter(Boolean).join(', ')

  const payload = (): Partial<Waybill> => {
    const clean = crew.filter(c => c.driver_id || c.vehicle_id || c.type_id)
    return {
      cargo: w.cargo, client: w.client, service_id: w.service_id, from_label: w.from_label, to_label: w.to_label,
      route: w.route, stops: w.stops, distance_km: w.distance_km, weight_t: w.weight_t, modifiers: w.modifiers, price,
      notes: w.notes,
      ...(crewEditable ? { crew: clean, call_total: callTotal(clean, types, fleet, models), vehicle: crewSummary(clean) } : {}),
      ...(manager || isNew ? { driver_id: clean.find(c => c.driver_id)?.driver_id ?? null } : {}),
    }
  }

  const save = () => run(async () => {
    if (!crew.some(c => c.driver_id)) throw new Error('Укажите хотя бы одного водителя')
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
    // A driver who finishes the trip signs it right away, if his signature is uploaded
    if (status === 'done' && canSign && sigs.of(me!.id)) await signWaybill({ id: w.id!, driver_signs: saved?.driver_signs ?? [] }, me!.id).catch(() => undefined)
  })
  const sign = () => run(async () => {
    if (!sigs.of(me!.id)) throw new Error('Сначала загрузите свою подпись на странице «Сотрудникам»')
    await signWaybill({ id: w.id!, driver_signs: saved?.driver_signs ?? [] }, me!.id)
  })
  const approve = () => run(async () => {
    const p = payload()
    await db.update('waybills', w.id!, p)
    await approveWaybill({ ...(w as Waybill), ...p, price } as Waybill, rules, me!)
    const vkCfg = company[0]?.settings?.vk_notify as VkNotify | undefined
    if (supabase && vkCfg?.enabled && vkCfg.events?.waybill_image) {
      const base = docData()
      const d = { ...base, status: statusTitle.approved, approved: fmtDateTime(new Date().toISOString()), approvedBy: me!.nickname,
        signs: { ...base.signs!, approver: sigs.of(me!.id), seal: sigs.seal } }
      setVkNote('Отправляю путевой лист в беседу ВК…')
      sendWaybillToVk(w.id!, d).then(() => setVkNote('✅ Путевой лист отправлен в беседу ВК'), e => setVkNote('⚠️ ' + (e instanceof Error ? e.message : String(e))))
    }
  })
  const toVk = () => run(async () => {
    setVkNote('Отправляю путевой лист в беседу ВК…')
    try { await sendWaybillToVk(w.id!, docData()) } catch (e) { setVkNote(''); throw e }
    setVkNote('✅ Путевой лист отправлен в беседу ВК')
  })
  const remove = () => run(async () => { await db.remove('waybills', w.id!); nav('/waybills') })

  const bonusPreview = waybillBonus({ distance_km: w.distance_km ?? 0, price, drivers: Math.max(1, drivers.length) }, rules)
  // Legacy waybills have a hand-drawn route without stops
  const stops = w.stops ?? []
  const usedVehicles = new Set(crew.map(c => c.vehicle_id).filter(Boolean))

  /** Saved label, or the address worked out from the map point when the label says nothing */
  const labelOf = (label: string | null | undefined, p?: Point) =>
    !isGenericLabel(label) ? label!.trim() : p && places.length ? placeName(p, places) : ''
  const docData = (): WaybillDoc => ({
    company: company[0]?.name ?? 'GreenDelivery',
    number: w.number ?? 0,
    status: statusTitle[w.status ?? 'planned'],
    created: fmtDateTime(w.created_at), started: fmtDateTime(w.started_at), finished: fmtDateTime(w.finished_at), approved: fmtDateTime(w.approved_at),
    from: labelOf(w.from_label, stops[0]), to: labelOf(w.to_label, stops.length > 1 ? stops[stops.length - 1] : undefined),
    stops: stops.slice(1, -1).map(p => placeName(p, places)).filter(Boolean),
    cargo: w.cargo ?? '', client: w.client ?? '', weight: w.weight_t ?? 0,
    service: service?.name ?? '',
    modifiers: (service?.modifiers ?? []).filter(m => (w.modifiers ?? []).includes(m.key)).map(m => m.title),
    crew: crew.map(c => {
      const t = typeOf(crewType(c, fleet, models))
      return { driver: c.driver_id ? name(c.driver_id) : '', vehicle: vehicleTitle(c.vehicle_id) || (t ? t.name : ''), call: t ? money(t.call_price) : '' }
    }),
    price: money(w.price ?? 0), notes: w.notes ?? '',
    dispatcher: w.created_by ? name(w.created_by) : '', approvedBy: w.approved_by ? name(w.approved_by) : '',
    signs: {
      dispatcher: sigs.of(w.created_by),
      approver: w.status === 'approved' ? sigs.of(w.approved_by) : undefined,
      seal: w.status === 'approved' ? sigs.seal : undefined,
      drivers: drivers.map(id => ({ name: name(id), img: signedIds.has(id) ? sigs.of(id) : undefined })),
    },
  })
  const exportDoc = (kind: 'pdf' | 'png' | 'doc') => run(async () => {
    const m = await import('../lib/waybillDoc')
    const d = docData()
    if (kind === 'pdf') await m.downloadPdf(d)
    else if (kind === 'png') await m.downloadPng(d)
    else m.downloadDoc(d)
  })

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
          {!isNew && <div className="row" style={{ gap: 6 }}>
            <button className="ghost" disabled={busy} onClick={() => exportDoc('pdf')} title="Бланк путевого листа в PDF">📄 PDF</button>
            <button className="ghost" disabled={busy} onClick={() => exportDoc('png')} title="Картинкой: удобно отправить в ВК или на форум">🖼 Картинка</button>
            <button className="ghost" disabled={busy} onClick={() => exportDoc('doc')} title="Документ Word">📝 Word</button>
            {manager && supabase && <button className="ghost" disabled={busy} onClick={toVk} title="Отправить картинку путевого листа в беседу сотрудников">📤 В беседу ВК</button>}
          </div>}
          {editable && <button className="primary" disabled={busy} onClick={save}>{isNew ? 'Создать' : 'Сохранить'}</button>}
          {!isNew && w.status === 'planned' && (manager || mineOrCreated) && <button disabled={busy} onClick={() => setStatus('in_progress', 'waybill_started')}>🚚 Выехать</button>}
          {!isNew && w.status === 'in_progress' && (manager || mineOrCreated) && <button disabled={busy} onClick={() => setStatus('done', 'waybill_done')}>🏁 Завершить рейс</button>}
          {canSign && <button disabled={busy} onClick={sign} title="Поставить свою подпись в путевом листе">✍️ Подписать</button>}
          {!isNew && w.status === 'done' && manager && <button className="primary" disabled={busy} onClick={approve}>✅ Подтвердить и начислить премию</button>}
          {!isNew && ['planned', 'in_progress', 'done'].includes(w.status!) && (manager || (mineOrCreated && w.status === 'planned')) &&
            <button className="danger" disabled={busy} onClick={() => setStatus('cancelled', 'waybill_cancelled')}>Отменить</button>}
          {!isNew && manager && <button className="ghost" disabled={busy} onClick={remove}>Удалить</button>}
        </div>
      </div>
      <ErrorBox error={error} />
      {vkNote && <div className="note small">{vkNote}</div>}

      <div className="grid wb-grid">
        <div className="stack">
          <div className="card stack">
            <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <Field label="🟢 Откуда" wide><PlaceInput value={w.from_label ?? ''} places={places} disabled={!editable} onChange={v => set({ from_label: v })} /></Field>
              <Field label="🔴 Куда" wide><PlaceInput value={w.to_label ?? ''} places={places} disabled={!editable} onChange={v => set({ to_label: v })} /></Field>
              <Field label="Груз" wide><input disabled={!editable} value={w.cargo ?? ''} onChange={e => set({ cargo: e.target.value })} placeholder="Мебель, стройматериалы…" /></Field>
              <Field label="Клиент"><input disabled={!editable} value={w.client ?? ''} onChange={e => set({ client: e.target.value })} placeholder="Ник или организация" /></Field>
              <Field label="Вес, т"><input disabled={!editable} type="number" min={0} step={0.1} value={w.weight_t ?? 0} onChange={e => set({ weight_t: Number(e.target.value) })} /></Field>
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
              <Field label="Стоимость, ₽">
                <input type="number" disabled={!editable || (autoPrice !== null && !manualPrice)} value={price}
                  onChange={e => set({ price: Number(e.target.value) })} />
              </Field>
              {autoPrice !== null && editable && manager && (
                <label className="check wide small"><input type="checkbox" checked={manualPrice} onChange={e => { setManualPrice(e.target.checked); set({ price: autoPrice }) }} /> Указать цену вручную</label>
              )}
              <Field label="Примечание" wide><textarea disabled={!editable} rows={2} value={w.notes ?? ''} onChange={e => set({ notes: e.target.value })} /></Field>
            </div>
            {service && (
              <div className="price-lines small">
                <div><span>Услуга: {service.name}</span><b>{money(servicePrice(service, w.distance_km ?? 0, w.weight_t ?? 0, w.modifiers ?? []))}</b></div>
                <div><span>Подача транспорта ({crew.length} шт.)</span><b>{money(calls)}</b></div>
              </div>
            )}
            <div className="small muted stack" style={{ gap: 4 }}>
              {w.status === 'approved'
                ? <div>Премия {drivers.length > 1 ? 'каждому водителю' : 'водителю'}: <b className="pos">{money(w.bonus ?? 0)}</b></div>
                : <div>Премия после подтверждения{drivers.length > 1 ? ' (каждому водителю)' : ''}: <b>{money(bonusPreview)}</b></div>}
              {!isNew && <>
                <div>Создан: {fmtDateTime(w.created_at)} ({name(w.created_by)})</div>
                {w.started_at && <div>Выезд: {fmtDateTime(w.started_at)}</div>}
                {w.finished_at && <div>Завершён: {fmtDateTime(w.finished_at)}</div>}
                {w.approved_at && <div>Подтвердил: {name(w.approved_by)}, {fmtDateTime(w.approved_at)}</div>}
                <div className="sign-list mt">
                  <b style={{ color: 'var(--text)' }}>✍️ Подписи</b>
                  {drivers.map(id => (
                    <div key={id}>{signedIds.has(id) ? '✅' : '⏳'} {name(id)} (водитель){signedIds.has(id) ? '' : sigs.of(id) ? ': ещё не подписал' : ': подпись не загружена'}</div>
                  ))}
                  {w.status === 'approved'
                    ? <div>{sigs.of(w.approved_by) ? '✅' : '⚠️'} {name(w.approved_by)} (подтвердил){sigs.of(w.approved_by) ? '' : ': подпись не загружена'}{sigs.seal ? ' + печать' : ''}</div>
                    : manager && !sigs.of(me?.id) && <div>⚠️ Загрузите свою подпись на странице «Сотрудникам», чтобы она стояла при подтверждении</div>}
                </div>
              </>}
            </div>
          </div>

          <div className="card stack">
            <div className="row between">
              <h2>👷 Экипаж и транспорт</h2>
              {crewEditable && <button className="ghost" onClick={() => setCrew([...crew, { driver_id: null, vehicle_id: null, type_id: crew[crew.length - 1]?.type_id ?? null }])}>+ Водитель</button>}
            </div>
            {crew.length === 0 && <div className="empty">Никого не назначено</div>}
            {crew.map((c, i) => {
              const v = fleet.find(f => f.id === c.vehicle_id)
              const m = modelOf(v?.model_id)
              const t = typeOf(crewType(c, fleet, models))
              return (
                <div key={i} className="crew-row">
                  <Photo small src={m?.photo_url ?? models.find(x => x.type_id === t?.id)?.photo_url} alt={m?.name ?? t?.name ?? ''} />
                  <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                    {crewEditable ? <>
                      <EmployeeSelect value={c.driver_id} onChange={d => updMember(i, { driver_id: d })} />
                      <select value={c.vehicle_id ?? ''} onChange={e => {
                        const vid = e.target.value || null
                        const vm = modelOf(fleet.find(f => f.id === vid)?.model_id)
                        updMember(i, { vehicle_id: vid, type_id: vm?.type_id ?? c.type_id })
                      }}>
                        <option value="">— машина компании не выбрана —</option>
                        {fleet.filter(f => f.status === 'active' && (!usedVehicles.has(f.id) || f.id === c.vehicle_id)).map(f => (
                          <option key={f.id} value={f.id}>{vehicleTitle(f.id)}</option>
                        ))}
                      </select>
                      {!c.vehicle_id && (
                        <select value={c.type_id ?? ''} onChange={e => updMember(i, { type_id: e.target.value || null })}>
                          <option value="">— тип транспорта —</option>
                          {types.map(tt => <option key={tt.id} value={tt.id}>{tt.icon} {tt.name} · подача {money(tt.call_price)}</option>)}
                        </select>
                      )}
                    </> : <>
                      <b>{c.driver_id ? name(c.driver_id) : 'Водитель не назначен'}</b>
                      <span className="muted small">{vehicleTitle(c.vehicle_id) || (t ? `${t.icon} ${t.name}` : 'Транспорт не указан')}</span>
                    </>}
                  </div>
                  <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                    {t && <span className="small muted nowrap">подача {money(t.call_price)}</span>}
                    {crewEditable && crew.length > 1 && <button className="ghost small" title="Убрать" onClick={() => setCrew(crew.filter((_, j) => j !== i))}>✕</button>}
                  </div>
                </div>
              )
            })}
            {fleet.length === 0 && crewEditable && <div className="muted small">В автопарке пока нет машин: можно выбрать только тип транспорта. <Link to="/fleet">Автопарк</Link></div>}
          </div>
        </div>

        <div className="stack">
          <MapView stops={stops} route={w.route ?? []} places={places} editable={editable} onStopsChange={setStops} />
          {places.length === 0 && <div className="muted small">Названия мест с вики не загрузились, карта работает без них.</div>}
        </div>
      </div>
    </div>
  )
}

function PlaceInput({ value, places, onChange, disabled }: { value: string; places: Place[]; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <>
      <input list="gd-places" disabled={disabled} value={value} onChange={e => onChange(e.target.value)} placeholder="Точка на карте или название" />
      <datalist id="gd-places">
        {places.map(p => <option key={p.kind + p.name} value={p.name}>{p.kind}{p.address ? ' · ' + p.address : ''}</option>)}
      </datalist>
    </>
  )
}
