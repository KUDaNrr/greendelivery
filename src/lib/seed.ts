// Initial data, imported from the company's Google Sheet (tab "Штат").
// Used for the SQL seed (scripts/gen-seed.mjs) and for demo mode.
import type { BonusRule, CompanyInfo, Employee, Perm, Position, Service, Transaction } from './types'

const P = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`
const E = (id: number) => `00000000-0000-4000-9000-${String(id).padStart(12, '0')}`
const S = (id: number) => `00000000-0000-4000-a000-${String(id).padStart(12, '0')}`
const B = (id: number) => `00000000-0000-4000-b000-${String(id).padStart(12, '0')}`

const ALL: Perm[] = ['staff', 'roles', 'prices', 'orders', 'waybills', 'finance', 'payroll', 'attendance', 'company', 'settings']
type PosRow = [name: string, salary: number, access: Position['access'], perms: Perm[]]
const posRows: PosRow[] = [
  ['Владелец', 200000, 'leader', ALL],
  ['Директор', 200000, 'leader', ALL],
  ['Заместитель директора', 200000, 'manager', ['staff', 'prices', 'orders', 'waybills', 'finance', 'payroll', 'attendance', 'company']],
  ['Главный менеджер', 200000, 'manager', ['prices', 'orders', 'waybills']],
  ['Начальник отдела кадров', 250000, 'manager', ['staff', 'attendance']],
  ['Сотрудник отдела кадров', 200000, 'employee', ['staff']],
  ['Главный бухгалтер', 250000, 'manager', ['finance', 'payroll']],
  ['Бухгалтер', 175000, 'employee', ['finance']],
  ['Начальник автоколонны', 250000, 'manager', ['staff', 'prices', 'orders', 'waybills', 'attendance']],
  ['Старший водитель', 200000, 'employee', ['orders']],
  ['Старший механик', 200000, 'employee', []],
  ['Водитель', 175000, 'employee', []],
  ['Механик', 150000, 'employee', []],
  ['Грузчик', 150000, 'employee', []],
  ['Стажёр', 100000, 'employee', []],
]
export const seedPositions: Position[] = posRows.map(([name, salary, access, permissions], i) => ({
  id: P(i + 1), name, salary, access, sort: i + 1, permissions,
}))
const pos = (name: string) => seedPositions.find(p => p.name === name)!.id

type Row = [nick: string, fio: string, position: string, vk: string]
const rows: Row[] = [
  ['Roma_Kudan', 'Кудан Роман Юрьевич', 'Директор', 'Рома Кудан'],
  ['Aleksey_Lukonushkin', '', 'Владелец', 'Алексей'],
  ['Valery_Shantsev', '', 'Директор', 'https://vk.ru/dj_rave_nn'],
  ['Artem_Froer', 'Максимов Артём Дмитриевич', 'Заместитель директора', 'Егор Черкасов'],
  ['Alexander_Dmitriev', 'Дмитриев Александр Александрович', 'Главный менеджер', 'Евгений Егоров'],
  ['Andrey_Kudan', 'Кудан Андрей Юрьевич', 'Главный менеджер', 'Роман Егоров'],
  ['Oleg_Nevskiy', 'Невский Олег Сергеевич', 'Главный менеджер', 'https://vk.ru/pandda01'],
  ['Angelina_Romanova', 'Романова Ангелина Ивановна', 'Главный бухгалтер', 'Ангелина Романова'],
  ['Maksim_Berinov', 'Беринов Максим Данилович', 'Начальник автоколонны', 'https://vk.ru/sunlight25'],
  ['Igor_Suvorov', 'Суворов Игорь Сергеевич', 'Механик', 'https://vk.ru/17d4n'],
  ['Sanya_Izmailow', 'Измайлов Александр Павлович', 'Водитель', 'https://m.vk.ru/sasniy1raz'],
]

export const seedEmployees: Employee[] = rows.map(([nick, fio, position, vk], i) => {
  const isUrl = /^https?:\/\//.test(vk)
  return {
    id: E(i + 1),
    user_id: null,
    link_status: 'none',
    nickname: nick,
    full_name: fio,
    position_id: pos(position),
    vk_url: isUrl ? vk.replace('://m.vk', '://vk') : '',
    vk_id: null,
    avatar_url: '',
    warnings: 0,
    status: 'active',
    hired_at: '2026-10-01',
    note: isUrl ? '' : `ВК: ${vk}`,
    is_admin: false,
    created_at: '2026-10-01T00:00:00Z',
  }
})

export const seedCompany: CompanyInfo = {
  id: 1,
  name: 'GreenDelivery',
  slogan: 'Транспортная компания. Доставим всё, везде и вовремя.',
  about:
    'GreenDelivery — транспортная компания на сервере GreenTech RolePlay. ' +
    'Мы перевозим грузы по всей Нижегородской области: от небольших посылок до крупногабаритных грузов. ' +
    'Работаем честно, быстро и по прозрачным ценам.',
  links: [
    { title: 'Сайт сервера', url: 'https://greentech-rp.com/' },
    { title: 'Вики сервера', url: 'https://wiki.greentech-rp.com/' },
  ],
  settings: { km_per_px: 0.01, currency: '₽' },
  updated_at: '2026-12-07T00:00:00Z',
}

export const seedServices: Service[] = [
  {
    id: S(1), name: 'Доставка посылки', description: 'Небольшой груз до 50 кг по городу',
    pricing: 'fixed', price: 15000, base_price: 0, per_km: 0, per_ton: 0, min_price: 0,
    modifiers: [], active: true, sort: 1,
  },
  {
    id: S(2), name: 'Переезд', description: 'Перевозка мебели и вещей, грузчики включены',
    pricing: 'fixed', price: 120000, base_price: 0, per_km: 0, per_ton: 0, min_price: 0,
    modifiers: [], active: true, sort: 2,
  },
  {
    id: S(3), name: 'Грузоперевозка', description: 'Цена зависит от расстояния и веса груза',
    pricing: 'dynamic', price: 0, base_price: 20000, per_km: 2500, per_ton: 5000, min_price: 30000,
    modifiers: [
      { key: 'urgent', title: 'Срочно', factor: 1.5 },
      { key: 'night', title: 'Ночная доставка', factor: 1.2 },
      { key: 'fragile', title: 'Хрупкий груз', factor: 1.3 },
    ],
    active: true, sort: 3,
  },
  {
    id: S(4), name: 'Междугородняя перевозка', description: 'Между городами области, цена от расстояния',
    pricing: 'dynamic', price: 0, base_price: 50000, per_km: 3000, per_ton: 7000, min_price: 80000,
    modifiers: [
      { key: 'urgent', title: 'Срочно', factor: 1.5 },
      { key: 'escort', title: 'С сопровождением', factor: 1.4 },
    ],
    active: true, sort: 4,
  },
]

export const seedBonusRules: BonusRule[] = [
  { id: B(1), name: 'За каждый выполненный рейс', kind: 'per_waybill', value: 5000, active: true },
  { id: B(2), name: 'За километр пути', kind: 'per_km', value: 200, active: true },
  { id: B(3), name: 'Процент от стоимости заказа', kind: 'percent_of_price', value: 5, active: true },
]

// Ledger history from the sheet tab "Октябрь 2026"
const T = (id: number) => `00000000-0000-4000-c000-${String(id).padStart(12, '0')}`
const tx = (i: number, date: string, kind: Transaction['kind'], amount: number, category: string, comment = ''): Transaction => ({
  id: T(i), date, kind, category, amount, comment, employee_id: null, waybill_id: null, payroll_id: null,
  created_by: null, created_at: `${date}T12:00:00Z`,
})
export const seedTransactions: Transaction[] = [
  tx(1, '2026-10-12', 'income', 2000000, 'Пополнение'),
  tx(2, '2026-10-13', 'expense', 1000000, 'Премии'),
  tx(3, '2026-10-16', 'expense', 900000, 'Премии'),
  tx(4, '2026-10-19', 'income', 9000000, 'Пополнение', 'От Лёши'),
  tx(5, '2026-10-19', 'expense', 4715000, 'Зарплата'),
  tx(6, '2026-10-25', 'expense', 4750000, 'Зарплата'),
]
