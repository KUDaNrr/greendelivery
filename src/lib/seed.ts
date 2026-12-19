// Initial data, imported from the company's Google Sheet (tab "Штат").
// Used for the SQL seed (scripts/gen-seed.mjs) and for demo mode.
import type { BonusRule, CompanyInfo, Employee, Perm, Position, Service, Transaction, VehicleModel, VehicleType } from './types'

const P = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`
const E = (id: number) => `00000000-0000-4000-9000-${String(id).padStart(12, '0')}`
const S = (id: number) => `00000000-0000-4000-a000-${String(id).padStart(12, '0')}`
const B = (id: number) => `00000000-0000-4000-b000-${String(id).padStart(12, '0')}`

const ALL: Perm[] = ['staff', 'roles', 'prices', 'orders', 'waybills', 'fleet', 'finance', 'payroll', 'attendance', 'company', 'settings']
type PosRow = [name: string, salary: number, access: Position['access'], perms: Perm[]]
const posRows: PosRow[] = [
  ['Владелец', 200000, 'leader', ALL],
  ['Директор', 200000, 'leader', ALL],
  ['Заместитель директора', 200000, 'manager', ['staff', 'prices', 'orders', 'waybills', 'fleet', 'finance', 'payroll', 'attendance', 'company']],
  ['Главный менеджер', 200000, 'manager', ['prices', 'orders', 'waybills']],
  ['Начальник отдела кадров', 250000, 'manager', ['staff', 'attendance']],
  ['Сотрудник отдела кадров', 200000, 'employee', ['staff']],
  ['Главный бухгалтер', 250000, 'manager', ['finance', 'payroll']],
  ['Бухгалтер', 175000, 'employee', ['finance']],
  ['Начальник автоколонны', 250000, 'manager', ['staff', 'prices', 'orders', 'waybills', 'fleet', 'attendance']],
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

// Vehicle types and the models picked from the wiki catalogue (same as migration 0005)
const VT = (id: number) => `11111111-0000-4000-8000-${String(id).padStart(12, '0')}`
export const seedVehicleTypes: VehicleType[] = [
  { id: VT(1), name: 'Фура', icon: '🚛', call_price: 25000, description: 'Седельный тягач с полуприцепом: крупные и тяжёлые грузы, межгород', sort: 1 },
  { id: VT(2), name: 'Грузовик', icon: '🚚', call_price: 15000, description: 'Бортовой или тентованный грузовик средней грузоподъёмности', sort: 2 },
  { id: VT(3), name: 'Газель', icon: '🛻', call_price: 7000, description: 'Малотоннажный грузовик для города', sort: 3 },
  { id: VT(4), name: 'Грузовой фургон', icon: '🚐', call_price: 8000, description: 'Закрытый фургон: посылки, мебель, переезды', sort: 4 },
  { id: VT(5), name: 'Прочее', icon: '🚗', call_price: 5000, description: 'Другой транспорт', sort: 5 },
]
type ModelRow = [wiki: number, name: string, type: number, year: number, speed: number, power: string, fuel: string, seats: number | null, price: number]
const modelRows: ModelRow[] = [
  [514, 'Volvo FH 750', 1, 2018, 110, '345/469', 'ДТ', 2, 8500000],
  [403, 'Kamaz', 1, 2021, 101, '295/455', 'ДТ', 2, 7500000],
  [515, 'Renault Premium', 1, 2008, 101, '331/450', 'ДТ', 2, 6500000],
  [3819, 'Scania R620', 2, 2012, 141, '206/280', 'ДТ', 2, 8500000],
  [3817, 'Gazon Next', 2, 2022, 129, '112/152', 'ДТ', 2, 3500000],
  [3818, 'MAN TGL', 4, 2022, 138, '149/190', 'ДТ', 2, 7000000],
  [440, 'FIAT Ducato', 4, 2012, 136, '88/120', 'ДТ', null, 1100000],
  [482, 'Volkswagen T5', 4, 2014, 137, '103/140', 'ДТ', null, 1500000],
  [3821, 'Gazel Next', 3, 2018, 119, '79/107', 'АИ-95', 2, 1800000],
  [3820, 'Газель Бизнес', 3, 2015, 119, '88/120', 'ДТ', 2, 1500000],
  [609, 'ГАЗель', 3, 2010, 102, '88/120', 'ДТ', 2, 1100000],
]
export const seedVehicleModels: VehicleModel[] = modelRows.map(([wiki, name, type, year, speed, power, fuel, seats, price], i) => ({
  id: `11111111-0000-4000-9000-${String(i + 1).padStart(12, '0')}`, wiki_id: wiki, name, type_id: VT(type), year,
  photo_url: `https://wiki.greentech-rp.com/images/vehicles/${wiki}.png`, max_speed: speed, power, fuel, seats, price, sort: i + 1,
}))

export const DEFAULT_STAFF_RULES = `# Общие положения
- Сотрудник GreenDelivery представляет компанию: ведите себя вежливо с клиентами, коллегами и другими игроками.
- Указания руководства и начальника автоколонны выполняются без споров; не согласны — обсудите после рейса.
- Каждый рейс оформляется путевым листом. Рейс без путевого не засчитывается и премия за него не начисляется.

# Транспорт компании
- Машины компании всегда должны быть целы и чисты. Повредили — сразу сообщите механику или начальнику автоколонны.
- Транспорт берётся только для рабочих рейсов. Личные поездки, гонки и трюки на машинах компании запрещены.
- Соблюдайте ПДД: не превышайте скорость с грузом, не паркуйтесь где попало, не оставляйте машину открытой.
- После рейса верните машину на базу и заправьте её.
- Ущерб, причинённый по вине водителя, возмещается из его зарплаты.

# Груз и клиенты
- Груз доставляется целым, вовремя и точно по адресу из путевого листа.
- Цены называйте только по прайсу компании. Брать деньги «мимо кассы» запрещено.
- Если рейс срывается, заранее предупредите клиента и руководство.

# Дисциплина
- Не можете выйти на работу — предупредите руководство заранее.
- Нарушение правил наказывается выговором. 3/3 выговора — увольнение.`

export interface QuizQuestion { q: string; options: string[]; correct?: number }
export interface QuizDef { questions: QuizQuestion[]; pass_percent: number }

/** Starter rules test, same as in migration 0012 */
export const DEFAULT_QUIZ: QuizDef = {
  pass_percent: 80,
  questions: [
    { q: 'Что нужно оформить на каждый рейс?', options: ['Ничего, достаточно сказать в рацию', 'Путевой лист на сайте', 'Скриншот в беседу'], correct: 1 },
    { q: 'Будет ли премия за рейс без путевого листа?', options: ['Да, если рейс выполнен', 'Только по решению водителя', 'Нет, рейс не засчитывается'], correct: 2 },
    { q: 'Можно ли брать машину компании для личной поездки?', options: ['Нет, только для рабочих рейсов', 'Да, если вернуть до вечера', 'Да, если никто не видит'], correct: 0 },
    { q: 'Что делать, если повредили машину компании?', options: ['Ничего, починят сами', 'Сразу сообщить механику или начальнику автоколонны', 'Оставить машину и уйти'], correct: 1 },
    { q: 'Что нужно сделать с машиной после рейса?', options: ['Оставить у клиента', 'Вернуть на базу и заправить', 'Поставить где удобно'], correct: 1 },
    { q: 'По какой цене называть стоимость клиенту?', options: ['По прайсу компании', 'Как договоримся', 'Подороже, разница себе'], correct: 0 },
    { q: 'Рейс срывается. Как поступить?', options: ['Молча не приезжать', 'Заранее предупредить клиента и руководство', 'Передать груз первому встречному'], correct: 1 },
    { q: 'Сколько выговоров ведут к увольнению?', options: ['1', '5', '3'], correct: 2 },
  ],
}
