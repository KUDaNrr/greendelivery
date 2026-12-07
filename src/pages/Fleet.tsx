// Company fleet: vehicles with plates and VIN, vehicle models (from the server wiki) and vehicle types.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { money } from '../lib/calc'
import type { FleetVehicle, VehicleModel, VehicleType } from '../lib/types'
import { ErrorBox, Field, Modal, PageHead, useAction } from '../components/ui'
import { ModelCard, Photo, fleetStatus, useVehicles } from '../components/vehicles'

const WIKI_PHOTO = (id: number) => `https://wiki.greentech-rp.com/images/vehicles/${id}.png`

export default function Fleet() {
  const { can } = useAuth()
  const [tab, setTab] = useState<'fleet' | 'models'>('fleet')
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead title="Автопарк" sub="Машины компании, модели и типы транспорта с ценой подачи" />
      <div className="tabs">
        <button className={tab === 'fleet' ? 'on' : ''} onClick={() => setTab('fleet')}>🚛 Машины компании</button>
        <button className={tab === 'models' ? 'on' : ''} onClick={() => setTab('models')}>🧩 Модели и типы</button>
      </div>
      {tab === 'fleet' ? <FleetList canEdit={can('fleet')} /> : <ModelsAndTypes canEdit={can('fleet')} canPrices={can('fleet') || can('prices')} />}
    </div>
  )
}

function FleetList({ canEdit }: { canEdit: boolean }) {
  const { me } = useAuth()
  const { rows: fleet } = useTable('fleet')
  const { types, modelOf, typeOf } = useVehicles()
  const [type, setType] = useState<string>('')
  const [edit, setEdit] = useState<Partial<FleetVehicle> | null>(null)
  const { error, run } = useAction()
  const list = fleet
    .filter(v => !type || modelOf(v.model_id)?.type_id === type)
    .sort((a, b) => (modelOf(a.model_id)?.sort ?? 999) - (modelOf(b.model_id)?.sort ?? 999) || a.plate.localeCompare(b.plate))

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row between">
        <div className="row">
          <button className={`chip-btn${type === '' ? ' on' : ''}`} onClick={() => setType('')}>Все ({fleet.length})</button>
          {types.map(t => {
            const n = fleet.filter(v => modelOf(v.model_id)?.type_id === t.id).length
            return n ? <button key={t.id} className={`chip-btn${type === t.id ? ' on' : ''}`} onClick={() => setType(t.id)}>{t.icon} {t.name} ({n})</button> : null
          })}
        </div>
        {canEdit && <button className="primary" onClick={() => setEdit({ status: 'active', plate: '', vin: '', note: '' })}>+ Машина</button>}
      </div>
      <ErrorBox error={error} />
      {list.length === 0 && <div className="card empty">{fleet.length ? 'Нет машин этого типа' : 'В автопарке пока нет машин.'}{canEdit && !fleet.length && ' Добавьте первую кнопкой «+ Машина».'}</div>}
      <div className="vh-grid">
        {list.map(v => {
          const m = modelOf(v.model_id)
          const st = fleetStatus[v.status]
          return (
            <ModelCard key={v.id} m={m} type={typeOf(m?.type_id)}
              extra={<>
                <div className="row between nowrap">
                  <span className="plate">{v.plate || 'без номера'}</span>
                  <span className={st.badge}>{st.title}</span>
                </div>
                <div className="vin" title="VIN-код">VIN {v.vin || '—'}</div>
                {v.note && <div className="muted small">{v.note}</div>}
              </>}
              actions={canEdit ? <>
                <button className="ghost" onClick={() => setEdit(v)}>Изменить</button>
                <button className="ghost" onClick={() => run(async () => {
                  await db.remove('fleet', v.id)
                  await log(me, 'fleet_removed', `${m?.name ?? ''} ${v.plate}`)
                })}>Удалить</button>
              </> : undefined}
            />
          )
        })}
      </div>
      {edit && <FleetModal value={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function FleetModal({ value, onClose }: { value: Partial<FleetVehicle>; onClose: () => void }) {
  const { me } = useAuth()
  const { types, modelsOf, modelOf } = useVehicles()
  const [v, setV] = useState(value)
  const { busy, error, run } = useAction()
  const set = (p: Partial<FleetVehicle>) => setV({ ...v, ...p })
  const m = modelOf(v.model_id)
  const save = () => run(async () => {
    if (!v.model_id) throw new Error('Выберите модель')
    const data = { model_id: v.model_id, plate: (v.plate ?? '').trim().toUpperCase(), vin: (v.vin ?? '').trim().toUpperCase(), status: v.status ?? 'active', note: v.note ?? '' }
    if (value.id) await db.update('fleet', value.id, data)
    else { await db.insert('fleet', data); await log(me, 'fleet_added', `${m?.name ?? ''} ${data.plate}`) }
    onClose()
  })
  return (
    <Modal title={value.id ? 'Машина компании' : 'Новая машина'} onClose={onClose}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <Photo src={m?.photo_url} alt={m?.name ?? ''} />
        <div className="form" style={{ flex: 1 }}>
          <Field label="Модель" wide>
            <select value={v.model_id ?? ''} onChange={e => set({ model_id: e.target.value || null })}>
              <option value="">Выберите…</option>
              {types.map(t => (
                <optgroup key={t.id} label={`${t.icon} ${t.name}`}>
                  {modelsOf(t.id).map(x => <option key={x.id} value={x.id}>{x.name} {x.year ?? ''}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="Госномер"><input value={v.plate ?? ''} onChange={e => set({ plate: e.target.value })} placeholder="А123ВС 21" /></Field>
          <Field label="Статус">
            <select value={v.status} onChange={e => set({ status: e.target.value as FleetVehicle['status'] })}>
              {Object.entries(fleetStatus).map(([k, s]) => <option key={k} value={k}>{s.title}</option>)}
            </select>
          </Field>
          <Field label="VIN-код" wide><input value={v.vin ?? ''} onChange={e => set({ vin: e.target.value })} placeholder="17 символов" style={{ fontFamily: 'monospace' }} /></Field>
          <Field label="Заметка" wide><input value={v.note ?? ''} onChange={e => set({ note: e.target.value })} placeholder="Кто закреплён, где стоит…" /></Field>
        </div>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
      </div>
    </Modal>
  )
}

function ModelsAndTypes({ canEdit, canPrices }: { canEdit: boolean; canPrices: boolean }) {
  const { types, models, typeOf } = useVehicles()
  const [editModel, setEditModel] = useState<Partial<VehicleModel> | null>(null)
  const [editType, setEditType] = useState<Partial<VehicleType> | null>(null)
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card">
        <div className="row between">
          <h2>Типы транспорта и цена подачи</h2>
          {canEdit && <button className="ghost" onClick={() => setEditType({ icon: '🚚', call_price: 0, description: '', sort: types.length + 1 })}>+ Тип</button>}
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Тип</th><th>Описание</th><th className="right">Подача</th>{canPrices && <th></th>}</tr></thead>
            <tbody>
              {types.map(t => (
                <tr key={t.id}>
                  <td className="nowrap"><b>{t.icon} {t.name}</b></td>
                  <td className="muted">{t.description}</td>
                  <td className="right nowrap"><b>{money(t.call_price)}</b></td>
                  {canPrices && <td className="right"><button className="ghost" onClick={() => setEditType(t)}>Изменить</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="row between">
        <h2 style={{ margin: 0 }}>Модели</h2>
        {canEdit && <button className="primary" onClick={() => setEditModel({ sort: models.length + 1, power: '', fuel: 'ДТ', photo_url: '', price: 0 })}>+ Модель</button>}
      </div>
      <div className="vh-grid">
        {models.map(m => (
          <ModelCard key={m.id} m={m} type={typeOf(m.type_id)}
            extra={<div className="row between"><span className="muted small">в салоне</span><b className="pos">{money(m.price)}</b></div>}
            actions={canEdit ? <button className="ghost" onClick={() => setEditModel(m)}>Изменить</button> : undefined} />
        ))}
      </div>
      {editModel && <ModelModal value={editModel} onClose={() => setEditModel(null)} />}
      {editType && <TypeModal value={editType} canDelete={canEdit} onClose={() => setEditType(null)} />}
    </div>
  )
}

function ModelModal({ value, onClose }: { value: Partial<VehicleModel>; onClose: () => void }) {
  const { types } = useVehicles()
  const [m, setM] = useState(value)
  const { busy, error, run } = useAction()
  const set = (p: Partial<VehicleModel>) => setM({ ...m, ...p })
  const num = (s: string) => (s === '' ? null : Number(s))
  const save = () => run(async () => {
    if (!m.name?.trim()) throw new Error('Укажите название')
    const data = {
      name: m.name.trim(), type_id: m.type_id ?? null, year: m.year ?? null, wiki_id: m.wiki_id ?? null,
      photo_url: m.photo_url || (m.wiki_id ? WIKI_PHOTO(m.wiki_id) : ''), max_speed: m.max_speed ?? null,
      power: m.power ?? '', fuel: m.fuel ?? '', seats: m.seats ?? null, price: m.price ?? 0, sort: m.sort ?? 100,
    }
    if (value.id) await db.update('vehicle_models', value.id, data)
    else await db.insert('vehicle_models', data)
    onClose()
  })
  const remove = () => run(async () => { await db.remove('vehicle_models', value.id!); onClose() })
  return (
    <Modal title={value.id ? `Модель ${value.name}` : 'Новая модель'} onClose={onClose}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <Photo src={m.photo_url || (m.wiki_id ? WIKI_PHOTO(m.wiki_id) : undefined)} alt={m.name ?? ''} />
        <div className="form" style={{ flex: 1 }}>
          <Field label="Название"><input value={m.name ?? ''} onChange={e => set({ name: e.target.value })} /></Field>
          <Field label="Тип">
            <select value={m.type_id ?? ''} onChange={e => set({ type_id: e.target.value || null })}>
              <option value="">—</option>
              {types.map(t => <option key={t.id} value={t.id}>{t.icon} {t.name}</option>)}
            </select>
          </Field>
          <Field label="ID на вики"><input type="number" value={m.wiki_id ?? ''} onChange={e => set({ wiki_id: num(e.target.value), photo_url: e.target.value ? WIKI_PHOTO(Number(e.target.value)) : m.photo_url })} title="Номер картинки на wiki.greentech-rp.com/images/vehicles/<ID>.png" /></Field>
          <Field label="Год"><input type="number" value={m.year ?? ''} onChange={e => set({ year: num(e.target.value) })} /></Field>
          <Field label="Фото (ссылка)" wide><input value={m.photo_url ?? ''} onChange={e => set({ photo_url: e.target.value })} placeholder="Заполнится само по ID с вики" /></Field>
          <Field label="Макс. скорость, км/ч"><input type="number" value={m.max_speed ?? ''} onChange={e => set({ max_speed: num(e.target.value) })} /></Field>
          <Field label="Мощность, кВт/л.с."><input value={m.power ?? ''} onChange={e => set({ power: e.target.value })} placeholder="345/469" /></Field>
          <Field label="Топливо"><input value={m.fuel ?? ''} onChange={e => set({ fuel: e.target.value })} /></Field>
          <Field label="Мест"><input type="number" value={m.seats ?? ''} onChange={e => set({ seats: num(e.target.value) })} /></Field>
          <Field label="Цена в салоне, ₽"><input type="number" value={m.price ?? 0} onChange={e => set({ price: Number(e.target.value) })} /></Field>
          <Field label="Порядок"><input type="number" value={m.sort ?? 100} onChange={e => set({ sort: Number(e.target.value) })} /></Field>
        </div>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt between">
        <div>{value.id && <button className="danger" disabled={busy} onClick={remove}>Удалить модель</button>}</div>
        <div className="row">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
        </div>
      </div>
    </Modal>
  )
}

export function TypeModal({ value, onClose, canDelete }: { value: Partial<VehicleType>; onClose: () => void; canDelete?: boolean }) {
  const [t, setT] = useState(value)
  const { busy, error, run } = useAction()
  const set = (p: Partial<VehicleType>) => setT({ ...t, ...p })
  const save = () => run(async () => {
    if (!t.name?.trim()) throw new Error('Укажите название')
    const data = { name: t.name.trim(), icon: t.icon || '🚚', call_price: t.call_price ?? 0, description: t.description ?? '', sort: t.sort ?? 100 }
    if (value.id) await db.update('vehicle_types', value.id, data)
    else await db.insert('vehicle_types', data)
    onClose()
  })
  return (
    <Modal title={value.id ? `Тип: ${value.name}` : 'Новый тип транспорта'} onClose={onClose}>
      <div className="form">
        <Field label="Название"><input value={t.name ?? ''} onChange={e => set({ name: e.target.value })} /></Field>
        <Field label="Значок"><input value={t.icon ?? ''} onChange={e => set({ icon: e.target.value })} style={{ width: 80 }} /></Field>
        <Field label="Цена подачи, ₽"><input type="number" min={0} value={t.call_price ?? 0} onChange={e => set({ call_price: Number(e.target.value) })} /></Field>
        <Field label="Порядок"><input type="number" value={t.sort ?? 100} onChange={e => set({ sort: Number(e.target.value) })} /></Field>
        <Field label="Описание" wide><input value={t.description ?? ''} onChange={e => set({ description: e.target.value })} /></Field>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt between">
        <div>{value.id && canDelete && <button className="danger" disabled={busy} onClick={() => run(async () => { await db.remove('vehicle_types', value.id!); onClose() })}>Удалить тип</button>}</div>
        <div className="row">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
        </div>
      </div>
    </Modal>
  )
}
