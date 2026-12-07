import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { money, servicePrice } from '../lib/calc'
import type { Modifier, Service, VehicleType } from '../lib/types'
import { TypeCard, useVehicles } from '../components/vehicles'
import { TypeModal } from './Fleet'
import { ErrorBox, Field, Modal, useAction } from '../components/ui'

export default function Prices() {
  const { can } = useAuth()
  const { rows: services } = useTable('services')
  const [edit, setEdit] = useState<Partial<Service> | null>(null)
  const [editType, setEditType] = useState<Partial<VehicleType> | null>(null)
  const { types, modelsOf, typePhoto } = useVehicles()
  const manager = can('prices')
  const list = [...services].filter(s => s.active || manager).sort((a, b) => a.sort - b.sort)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <div><h1>Цены на услуги</h1><div className="sub">Фиксированные тарифы и калькулятор для перевозок по расстоянию и весу</div></div>
        {manager && <button className="primary" onClick={() => setEdit({ pricing: 'fixed', active: true, modifiers: [], sort: 100 })}>+ Услуга</button>}
      </div>
      <div className="grid g3" style={{ alignItems: 'start' }}>
        {list.map(s => <ServiceCard key={s.id} s={s} onEdit={manager ? () => setEdit(s) : undefined} />)}
      </div>
      {list.length === 0 && <div className="empty">Услуги ещё не добавлены</div>}
      <div className="page-head mt">
        <div><h2 style={{ margin: 0 }}>🚛 Подача транспорта</h2><div className="sub">Цена подачи прибавляется к стоимости за каждую машину в заказе</div></div>
        {manager && <button onClick={() => setEditType({ icon: '🚚', call_price: 5000, sort: 100 })}>+ Тип транспорта</button>}
      </div>
      <div className="vh-types">
        {types.map(t => <TypeCard key={t.id} t={t} photo={typePhoto(t.id)} models={modelsOf(t.id)} onClick={manager ? () => setEditType(t) : undefined} />)}
      </div>
      {manager && <div className="muted small">Нажмите на карточку, чтобы изменить цену подачи.</div>}
      {edit && <ServiceModal value={edit} onClose={() => setEdit(null)} />}
      {editType && <TypeModal value={editType} canDelete onClose={() => setEditType(null)} />}
    </div>
  )
}

function ServiceCard({ s, onEdit }: { s: Service; onEdit?: () => void }) {
  const [km, setKm] = useState(10)
  const [t, setT] = useState(1)
  const [mods, setMods] = useState<string[]>([])
  return (
    <div className="card lift stack" style={!s.active ? { opacity: .5 } : undefined}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>{s.name}</h2>
        <div className="row">
          <span className={'badge ' + (s.pricing === 'fixed' ? 'blue' : 'yellow')}>{s.pricing === 'fixed' ? 'Фиксированная' : 'Динамическая'}</span>
          {onEdit && <button className="ghost" onClick={onEdit}>Изменить</button>}
        </div>
      </div>
      {s.description && <div className="muted">{s.description}</div>}
      {s.pricing === 'fixed' ? (
        <div className="price-big">{money(s.price)}</div>
      ) : (
        <>
          <div className="small muted">
            {money(s.base_price)} + {money(s.per_km)}/км + {money(s.per_ton)}/т{s.min_price ? `, минимум ${money(s.min_price)}` : ''}
          </div>
          {s.modifiers.length > 0 && <div className="small muted">Надбавки: {s.modifiers.map(m => `${m.title} ×${m.factor}`).join(', ')}</div>}
          <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="Расстояние, км"><input type="number" min={0} value={km} onChange={e => setKm(Number(e.target.value))} /></Field>
            <Field label="Вес, т"><input type="number" min={0} step={0.1} value={t} onChange={e => setT(Number(e.target.value))} /></Field>
          </div>
          {s.modifiers.length > 0 && (
            <div className="row">
              {s.modifiers.map(m => (
                <label key={m.key} className="check small">
                  <input type="checkbox" checked={mods.includes(m.key)} onChange={e => setMods(e.target.checked ? [...mods, m.key] : mods.filter(k => k !== m.key))} />
                  {m.title}
                </label>
              ))}
            </div>
          )}
          <div className="row between"><span className="muted">Расчёт:</span><span className="price-big">{money(servicePrice(s, km, t, mods))}</span></div>
        </>
      )}
    </div>
  )
}

function ServiceModal({ value, onClose }: { value: Partial<Service>; onClose: () => void }) {
  const [s, setS] = useState(value)
  const { busy, error, run } = useAction()
  const set = (p: Partial<Service>) => setS({ ...s, ...p })
  const num = (k: keyof Service) => ({ type: 'number', value: (s[k] as number) ?? 0, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: Number(e.target.value) }) })
  const mods = s.modifiers ?? []
  const setMod = (i: number, p: Partial<Modifier>) => set({ modifiers: mods.map((m, j) => (j === i ? { ...m, ...p } : m)) })

  const save = () => run(async () => {
    if (!s.name?.trim()) throw new Error('Укажите название')
    const data: Partial<Service> = {
      name: s.name.trim(), description: s.description ?? '', pricing: s.pricing, price: s.price ?? 0, base_price: s.base_price ?? 0,
      per_km: s.per_km ?? 0, per_ton: s.per_ton ?? 0, min_price: s.min_price ?? 0, active: s.active ?? true, sort: s.sort ?? 100,
      modifiers: mods.filter(m => m.title).map((m, i) => ({ ...m, key: m.key || `m${Date.now()}${i}` })),
    }
    if (value.id) await db.update('services', value.id, data)
    else await db.insert('services', data)
    onClose()
  })

  return (
    <Modal title={value.id ? 'Услуга' : 'Новая услуга'} onClose={onClose}>
      <div className="form">
        <Field label="Название" wide><input value={s.name ?? ''} onChange={e => set({ name: e.target.value })} /></Field>
        <Field label="Описание" wide><input value={s.description ?? ''} onChange={e => set({ description: e.target.value })} /></Field>
        <Field label="Тип цены">
          <select value={s.pricing} onChange={e => set({ pricing: e.target.value as Service['pricing'] })}>
            <option value="fixed">Фиксированная</option><option value="dynamic">Динамическая</option>
          </select>
        </Field>
        <Field label="Порядок"><input {...num('sort')} /></Field>
        {s.pricing === 'fixed' ? (
          <Field label="Цена, ₽"><input {...num('price')} /></Field>
        ) : <>
          <Field label="Базовая цена, ₽"><input {...num('base_price')} /></Field>
          <Field label="За км, ₽"><input {...num('per_km')} /></Field>
          <Field label="За тонну, ₽"><input {...num('per_ton')} /></Field>
          <Field label="Минимум, ₽"><input {...num('min_price')} /></Field>
        </>}
        <div className="wide stack">
          <div className="muted small">Надбавки (множитель к цене)</div>
          {mods.map((m, i) => (
            <div key={i} className="row">
              <input style={{ flex: 2 }} placeholder="Название" value={m.title} onChange={e => setMod(i, { title: e.target.value })} />
              <input style={{ flex: 1 }} type="number" step={0.05} value={m.factor} onChange={e => setMod(i, { factor: Number(e.target.value) })} />
              <button className="ghost" onClick={() => set({ modifiers: mods.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <div><button className="ghost" onClick={() => set({ modifiers: [...mods, { key: '', title: '', factor: 1.2 }] })}>+ Надбавка</button></div>
        </div>
        <label className="check wide"><input type="checkbox" checked={s.active ?? true} onChange={e => set({ active: e.target.checked })} /> Показывать клиентам</label>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt between">
        <div>{value.id && <button className="danger" disabled={busy} onClick={() => run(async () => { await db.remove('services', value.id!); onClose() })}>Удалить</button>}</div>
        <div className="row"><button onClick={onClose}>Отмена</button><button className="primary" disabled={busy} onClick={save}>Сохранить</button></div>
      </div>
    </Modal>
  )
}
