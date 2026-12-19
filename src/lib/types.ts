export type Access = 'none' | 'employee' | 'manager' | 'leader'

export interface Position {
  id: string
  name: string
  salary: number
  access: Exclude<Access, 'none'>
  sort: number
  permissions: Perm[]
}

export type Perm = 'staff' | 'roles' | 'prices' | 'orders' | 'waybills' | 'fleet' | 'finance' | 'payroll' | 'attendance' | 'company' | 'settings'
export const PERMS: { key: Perm; title: string; hint: string }[] = [
  { key: 'staff', title: 'Состав', hint: 'Добавлять и редактировать сотрудников, принимать заявки, выговоры, увольнения' },
  { key: 'roles', title: 'Должности и права', hint: 'Назначать должности, выдавать «админа», настраивать права должностей' },
  { key: 'prices', title: 'Цены', hint: 'Менять услуги и цены' },
  { key: 'orders', title: 'Заказы клиентов', hint: 'Принимать и отклонять заказы, делать из них путевые листы' },
  { key: 'waybills', title: 'Путевые листы', hint: 'Подтверждать рейсы и начислять премии, назначать водителей' },
  { key: 'fleet', title: 'Автопарк', hint: 'Машины компании (номера, VIN), модели и типы транспорта, цены подачи' },
  { key: 'finance', title: 'Финансы', hint: 'Смотреть и вести доходы и расходы' },
  { key: 'payroll', title: 'Зарплаты', hint: 'Формировать ведомость и выдавать зарплату' },
  { key: 'attendance', title: 'Посещаемость', hint: 'Отмечать отсутствия, править смены' },
  { key: 'company', title: 'Страница компании', hint: 'Редактировать «О компании» и ссылки' },
  { key: 'settings', title: 'Настройки', hint: 'Бонусная система, масштаб карты' },
]

export interface Employee {
  id: string
  user_id: string | null
  link_status: 'none' | 'pending' | 'linked'
  nickname: string
  full_name: string
  position_id: string | null
  vk_url: string
  vk_id: number | null
  avatar_url: string
  warnings: number
  status: 'active' | 'pending' | 'fired'
  hired_at: string
  note: string
  is_admin: boolean
  created_at: string
}

export interface Client {
  id: string
  user_id: string
  nickname: string
  full_name: string
  vk_url: string
  created_at: string
}

export type OrderStatus = 'new' | 'accepted' | 'in_progress' | 'done' | 'rejected' | 'cancelled'
export interface Order {
  id: string
  number: number
  client_id: string
  service_id: string | null
  cargo: string
  from_label: string
  to_label: string
  weight_t: number
  distance_km: number
  modifiers: string[]
  estimate: number
  desired_time: string
  comment: string
  status: OrderStatus
  staff_note: string
  assigned_to: string | null
  waybill_id: string | null
  stops: Point[]
  route: Point[]
  vehicle_type_id: string | null
  vehicles: number
  created_at: string
  updated_at: string
}

export interface VehicleType {
  id: string
  name: string
  icon: string
  call_price: number
  description: string
  sort: number
}

export interface VehicleModel {
  id: string
  wiki_id: number | null
  name: string
  type_id: string | null
  year: number | null
  photo_url: string
  max_speed: number | null
  power: string
  fuel: string
  seats: number | null
  price: number
  sort: number
}

export interface FleetVehicle {
  id: string
  model_id: string | null
  plate: string
  vin: string
  status: 'active' | 'repair' | 'inactive'
  note: string
  created_at: string
}

/** One driver of a waybill with the vehicle they drive */
export interface CrewMember { driver_id: string | null; vehicle_id: string | null; type_id: string | null }

export interface LinkItem { title: string; url: string }

export interface CompanyInfo {
  id: 1
  name: string
  slogan: string
  about: string
  links: LinkItem[]
  settings: { km_per_px?: number; currency?: string; staff_rules?: string; show_app?: boolean; promotions?: unknown; vk_notify?: unknown; seal?: string }
  updated_at: string
}

export interface Modifier { key: string; title: string; factor: number }

export interface Service {
  id: string
  name: string
  description: string
  pricing: 'fixed' | 'dynamic'
  price: number
  base_price: number
  per_km: number
  per_ton: number
  min_price: number
  modifiers: Modifier[]
  active: boolean
  sort: number
}

export interface BonusRule {
  id: string
  name: string
  kind: 'per_waybill' | 'per_km' | 'percent_of_price'
  value: number
  active: boolean
}

export type WaybillStatus = 'planned' | 'in_progress' | 'done' | 'approved' | 'cancelled'
export type Point = [number, number]

export interface Waybill {
  id: string
  number: number
  cargo: string
  client: string
  service_id: string | null
  from_label: string
  to_label: string
  route: Point[]
  stops: Point[]
  distance_km: number
  weight_t: number
  modifiers: string[]
  price: number
  call_total: number
  vehicle: string
  driver_id: string | null
  crew: CrewMember[]
  status: WaybillStatus
  bonus: number
  notes: string
  created_by: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  approved_at: string | null
  approved_by: string | null
  /** Drivers who signed (sign_waybill) */
  driver_signs?: { id: string; at: string }[]
}

export interface Transaction {
  id: string
  date: string
  kind: 'income' | 'expense'
  category: string
  amount: number
  comment: string
  employee_id: string | null
  waybill_id: string | null
  payroll_id: string | null
  created_by: string | null
  created_at: string
}

export interface Payroll {
  id: string
  period: string
  employee_id: string
  salary: number
  bonus: number
  penalty: number
  paid: boolean
  paid_at: string | null
  paid_by: string | null
}

export interface Shift {
  id: string
  employee_id: string
  started_at: string
  ended_at: string | null
  note: string
}

export interface Absence {
  id: string
  employee_id: string
  date: string
  kind: 'excused' | 'unexcused' | 'vacation'
  reason: string
  created_by: string | null
}

export interface ActivityEntry {
  id: string
  at: string
  actor_id: string | null
  employee_id: string | null
  action: string
  details: string
}

export interface Review {
  id: string
  order_id: string | null
  client_id: string | null
  author_name: string
  rating: number
  text: string
  driver_ids: string[]
  driver_names: string[]
  route: string
  created_at: string
}

export interface GameOnline {
  id: string
  week_start: string
  nickname: string
  employee_id: string | null
  game_rank: string
  minutes: number
  last_login: string | null
  imported_at: string
  imported_by: string | null
}

export interface Signature {
  id: string
  employee_id: string
  image: string
  updated_at: string
}

export interface Announcement {
  id: string
  title: string
  body: string
  pinned: boolean
  to_vk: boolean
  created_by: string | null
  created_at: string
}

export interface Warning {
  id: string
  employee_id: string
  reason: string
  issued_by: string | null
  issued_at: string
  expires_at: string | null
  removed_at: string | null
  removed_by: string | null
  remove_reason: string
}

export interface QuizResult {
  id: string
  employee_id: string
  score: number
  total: number
  passed: boolean
  taken_at: string
}

export interface Tables {
  positions: Position
  employees: Employee
  company_info: CompanyInfo
  services: Service
  bonus_rules: BonusRule
  waybills: Waybill
  transactions: Transaction
  payrolls: Payroll
  shifts: Shift
  absences: Absence
  activity_log: ActivityEntry
  clients: Client
  orders: Order
  vehicle_types: VehicleType
  vehicle_models: VehicleModel
  fleet: FleetVehicle
  reviews: Review
  game_online: GameOnline
  announcements: Announcement
  warnings: Warning
  quiz_results: QuizResult
  signatures: Signature
}
export type TableName = keyof Tables

export const TABLES: TableName[] = [
  'positions', 'employees', 'company_info', 'services', 'bonus_rules', 'waybills',
  'transactions', 'payrolls', 'shifts', 'absences', 'activity_log', 'clients', 'orders',
  'vehicle_types', 'vehicle_models', 'fleet', 'reviews', 'game_online',
  'announcements', 'warnings', 'quiz_results', 'signatures',
]
