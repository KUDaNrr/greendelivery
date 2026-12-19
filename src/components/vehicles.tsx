// Shared vehicle UI: type cards with photos, model cards like on the server wiki.
import { vehiclePhoto } from '../lib/wikimap'
import { useState, type ReactNode } from 'react'
import { useTable } from '../lib/store'
import { money } from '../lib/calc'
import type { FleetVehicle, VehicleModel, VehicleType } from '../lib/types'

export function useVehicles() {
  const { rows: types } = useTable('vehicle_types')
  const { rows: models } = useTable('vehicle_models')
  const sortedTypes = [...types].sort((a, b) => a.sort - b.sort)
  const sortedModels = [...models].sort((a, b) => a.sort - b.sort)
  const modelsOf = (typeId: string) => sortedModels.filter(m => m.type_id === typeId)
  const typePhoto = (typeId: string | null | undefined) => (typeId ? modelsOf(typeId).find(m => m.photo_url)?.photo_url : undefined)
  const typeOf = (id: string | null | undefined) => types.find(t => t.id === id)
  const modelOf = (id: string | null | undefined) => models.find(m => m.id === id)
  return { types: sortedTypes, models: sortedModels, modelsOf, typePhoto, typeOf, modelOf }
}

export const fleetStatus: Record<FleetVehicle['status'], { title: string; badge: string }> = {
  active: { title: 'На ходу', badge: 'badge green' },
  repair: { title: 'В ремонте', badge: 'badge yellow' },
  inactive: { title: 'Списана', badge: 'badge red' },
}

export function Photo({ src, alt, small }: { src?: string; alt: string; small?: boolean }) {
  // Saved copy first, then the wiki; after both fail, a placeholder
  const urls = vehiclePhoto(src)
  const [failed, setFailed] = useState<{ src?: string; n: number }>({ n: 0 })
  const n = failed.src === src ? failed.n : 0
  const url = urls[n]
  return (
    <div className={`vh-photo${small ? ' small' : ''}`}>
      {url ? <img key={url} src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed({ src, n: n + 1 })} /> : <span className="vh-none">🚚</span>}
    </div>
  )
}

/** Selectable vehicle type with its call-out price */
export function TypeCard({ t, photo, selected, onClick, models }: {
  t: VehicleType; photo?: string; selected?: boolean; onClick?: () => void; models?: VehicleModel[]
}) {
  return (
    <button type="button" className={`vh-type${selected ? ' on' : ''}`} onClick={onClick}>
      <Photo src={photo} alt={t.name} />
      <div className="vh-type-body">
        <b>{t.icon} {t.name}</b>
        <span className="muted small">{t.description}</span>
        {models && models.length > 0 && <span className="muted small">{models.map(m => m.name).join(', ')}</span>}
        <span className="vh-price">подача {money(t.call_price)}</span>
      </div>
    </button>
  )
}

/** Card of a vehicle model, optionally with fleet details (plate, VIN) */
export function ModelCard({ m, type, extra, actions }: { m?: VehicleModel; type?: VehicleType; extra?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="card lift vh-card">
      <Photo src={m?.photo_url} alt={m?.name ?? ''} />
      <div className="row between nowrap">
        <b className="vh-name">{m?.name ?? 'Модель не указана'}</b>
        <span className="muted">{m?.year ?? ''}</span>
      </div>
      {type && <span className="badge blue" style={{ alignSelf: 'flex-start' }}>{type.icon} {type.name}</span>}
      {m && (
        <div className="vh-specs">
          {m.max_speed != null && <span>⚡ {m.max_speed} км/ч</span>}
          {m.power && <span>🐎 {m.power} л.с.</span>}
          {m.fuel && <span>⛽ {m.fuel}</span>}
          {m.seats != null && <span>👥 {m.seats} места</span>}
        </div>
      )}
      {extra}
      {actions && <div className="row">{actions}</div>}
    </div>
  )
}
