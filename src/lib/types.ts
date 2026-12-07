export type Access = 'none' | 'employee' | 'manager' | 'leader'

export interface Position {
  id: string
  name: string
  salary: number
  access: Exclude<Access, 'none'>
  sort: number
}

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
  created_at: string
}

export interface LinkItem { title: string; url: string }

export interface CompanyInfo {
  id: 1
  name: string
  slogan: string
  about: string
  links: LinkItem[]
  settings: { km_per_px?: number; currency?: string }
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
  distance_km: number
  weight_t: number
  modifiers: string[]
  price: number
  vehicle: string
  driver_id: string | null
  status: WaybillStatus
  bonus: number
  notes: string
  created_by: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  approved_at: string | null
  approved_by: string | null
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
}
export type TableName = keyof Tables

export const TABLES: TableName[] = [
  'positions', 'employees', 'company_info', 'services', 'bonus_rules', 'waybills',
  'transactions', 'payrolls', 'shifts', 'absences', 'activity_log',
]
