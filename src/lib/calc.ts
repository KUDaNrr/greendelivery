import type { BonusRule, Point, Service, Waybill } from './types'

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
export const periodTitle = (p: string) => {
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
  let p = s.pricing === 'fixed' ? s.price : s.base_price + s.per_km * km + s.per_ton * tons
  for (const m of s.modifiers) if (modifiers.includes(m.key)) p *= m.factor
  if (s.pricing === 'dynamic') p = Math.max(p, s.min_price)
  return Math.round(p / 100) * 100
}

/** Automatic bonus for an approved waybill */
export function waybillBonus(w: Pick<Waybill, 'distance_km' | 'price'>, rules: BonusRule[]) {
  let b = 0
  for (const r of rules) {
    if (!r.active) continue
    if (r.kind === 'per_waybill') b += r.value
    if (r.kind === 'per_km') b += r.value * w.distance_km
    if (r.kind === 'percent_of_price') b += (w.price * r.value) / 100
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
