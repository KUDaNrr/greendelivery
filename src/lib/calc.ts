import type { BonusRule, CrewMember, FleetVehicle, Point, Service, VehicleModel, VehicleType, Waybill } from './types'

export const money = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} ₽`
export const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('ru-RU') : '—')
export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '—'
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Local YYYY-MM-DD of a timestamp */
export const localDay = (s: string) => {
  const d = new Date(s)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const periodOf = (s: string) => s.slice(0, 7)
export const currentPeriod = () => today().slice(0, 7)
/** Monday (YYYY-MM-DD) of the week that contains a local day: weekly payroll periods */
export const weekOf = (day: string) => {
  const d = new Date(day.slice(0, 10) + 'T12:00:00')
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const currentWeek = () => weekOf(today())
/** Period key of a day: weekly for 'YYYY-MM-DD' periods, monthly for old 'YYYY-MM' ones */
export const periodKey = (day: string, like: string) => like.length === 10 ? weekOf(day) : periodOf(day)
export const periodTitle = (p: string) => {
  if (p.length === 10) {
    const a = new Date(p + 'T12:00:00'), b = new Date(a); b.setDate(a.getDate() + 6)
    const dm = (d: Date) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')
    return `Неделя ${dm(a)} – ${dm(b)}`
  }
  const [y, m] = p.split('-').map(Number)
  const t = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1).replace(' г.', '')
}

/** Route length in map pixels */
export function routePx(route: Point[]) {
  let d = 0
  for (let i = 1; i < route.length; i++) {
    d += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1])
  }
  return d
}
export const routeKm = (route: Point[], kmPerPx: number) => Math.round(routePx(route) * kmPerPx * 10) / 10

/** Price of a service for a trip */
export function servicePrice(s: Service, km: number, tons: number, modifiers: string[]) {
  let p = s.pricing === 'fixed' ? s.price : s.base_price + s.per_ton * tons + 0 * km
  for (const m of s.modifiers) if (modifiers.includes(m.key)) p *= m.factor
  if (s.pricing === 'dynamic') p = Math.max(p, s.min_price)
  return Math.round(p / 100) * 100
}

/** Crew of a waybill (older waybills only have driver_id) */
export function crewOf(w: Pick<Waybill, 'crew' | 'driver_id'>): CrewMember[] {
  if (w.crew?.length) return w.crew
  return w.driver_id ? [{ driver_id: w.driver_id, vehicle_id: null, type_id: null }] : []
}
/** Distinct drivers of a waybill */
export const driversOf = (w: Pick<Waybill, 'crew' | 'driver_id'>) =>
  [...new Set(crewOf(w).map(c => c.driver_id).filter((x): x is string => !!x))]

/** Vehicle type of a crew member: from the chosen company vehicle, else the chosen type */
export function crewType(c: CrewMember, fleet: FleetVehicle[], models: VehicleModel[]) {
  if (c.vehicle_id) {
    const v = fleet.find(f => f.id === c.vehicle_id)
    const m = models.find(x => x.id === v?.model_id)
    if (m?.type_id) return m.type_id
  }
  return c.type_id
}
/** Sum of call-out prices for all vehicles of a crew */
export function callTotal(crew: CrewMember[], types: VehicleType[], fleet: FleetVehicle[], models: VehicleModel[]) {
  return crew.reduce((sum, c) => sum + (types.find(t => t.id === crewType(c, fleet, models))?.call_price ?? 0), 0)
}

/** Automatic bonus for each driver of an approved waybill (the price is shared between drivers) */
export function waybillBonus(w: Pick<Waybill, 'distance_km' | 'price'> & { drivers?: number }, rules: BonusRule[]) {
  const share = w.price / Math.max(1, w.drivers ?? 1)
  let b = 0
  for (const r of rules) {
    if (!r.active) continue
    if (r.kind === 'per_waybill') b += r.value
    if (r.kind === 'percent_of_price') b += (share * r.value) / 100
  }
  return Math.round(b)
}

export const statusTitle: Record<Waybill['status'], string> = {
  planned: 'Запланирован',
  in_progress: 'В пути',
  done: 'Выполнен',
  approved: 'Подтверждён',
  cancelled: 'Отменён',
}

export const accessTitle = { employee: 'Сотрудник', manager: 'Руководство отдела', leader: 'Руководство' }

/** Hours of a shift (open shifts count until now) */
export const shiftHours = (s: { started_at: string; ended_at: string | null }) =>
  ((s.ended_at ? new Date(s.ended_at) : new Date()).getTime() - new Date(s.started_at).getTime()) / 3.6e6
