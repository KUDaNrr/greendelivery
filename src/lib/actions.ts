// Business operations shared by the screens.
import { db } from './store'
import { driversOf, localDay, periodKey, periodTitle, today, waybillBonus } from './calc'
import type { BonusRule, Employee, OrderStatus, Payroll, Position, Waybill } from './types'

export async function log(actor: Employee | null, action: string, details = '', employeeId?: string | null) {
  if (!actor) return
  try {
    await db.insert('activity_log', { actor_id: actor.id, employee_id: employeeId ?? actor.id, action, details })
  } catch { /* logging must never break the action */ }
}

export async function approveWaybill(w: Waybill, rules: BonusRule[], me: Employee) {
  const drivers = driversOf(w)
  const bonus = waybillBonus({ ...w, drivers: drivers.length }, rules)
  const now = new Date().toISOString()
  await db.update('waybills', w.id, {
    status: 'approved', bonus, approved_at: now, approved_by: me.id, finished_at: w.finished_at ?? now,
  })
  if (w.price > 0) {
    await db.insert('transactions', {
      date: today(), kind: 'income', category: 'Перевозка', amount: w.price,
      comment: `Путевой лист №${w.number}${w.client ? ', ' + w.client : ''}`,
      employee_id: w.driver_id, waybill_id: w.id, created_by: me.id,
    })
  }
  await log(me, 'waybill_approved', `№${w.number}, премия ${bonus}${drivers.length > 1 ? ` каждому из ${drivers.length} водителей` : ''}`, w.driver_id)
  await syncOrder(w.id, 'done')
}

/** Move the client order linked to a waybill along with it (the database does this too; this covers demo mode). */
export async function syncOrder(waybillId: string, status: OrderStatus) {
  try {
    const o = db.peek('orders').find(x => x.waybill_id === waybillId && !['cancelled', 'rejected', 'done'].includes(x.status))
    if (o && o.status !== status) await db.update('orders', o.id, { status })
  } catch { /* no rights to orders: the database trigger handles it */ }
}

/** Bonus earned by each employee in a period, from approved waybills */
export function bonusesFor(period: string, waybills: Waybill[]) {
  const m = new Map<string, number>()
  for (const w of waybills) {
    if (w.status !== 'approved' || !w.approved_at) continue
    if (periodKey(localDay(w.approved_at), period) !== period) continue
    for (const d of driversOf(w)) m.set(d, (m.get(d) ?? 0) + w.bonus)
  }
  return m
}

/** Create or refresh unpaid payroll rows for every active employee */
export async function generatePayroll(
  period: string, employees: Employee[], positions: Position[], waybills: Waybill[], payrolls: Payroll[],
) {
  const bonuses = bonusesFor(period, waybills)
  const salaryOf = (e: Employee) => positions.find(p => p.id === e.position_id)?.salary ?? 0
  for (const e of employees.filter(e => e.status === 'active')) {
    const existing = payrolls.find(p => p.period === period && p.employee_id === e.id)
    const salary = salaryOf(e), bonus = bonuses.get(e.id) ?? 0
    if (!existing) await db.insert('payrolls', { period, employee_id: e.id, salary, bonus, penalty: 0, paid: false })
    else if (!existing.paid && (existing.salary !== salary || existing.bonus !== bonus))
      await db.update('payrolls', existing.id, { salary, bonus })
  }
}

export const payrollTotal = (p: Pick<Payroll, 'salary' | 'bonus' | 'penalty'>) => Math.max(0, p.salary + p.bonus - p.penalty)

export async function payPayroll(p: Payroll, employee: Employee | undefined, me: Employee) {
  const total = payrollTotal(p)
  await db.update('payrolls', p.id, { paid: true, paid_at: new Date().toISOString(), paid_by: me.id })
  if (total > 0) {
    await db.insert('transactions', {
      date: today(), kind: 'expense', category: 'Зарплата', amount: total,
      comment: `${employee?.nickname ?? ''} за ${periodTitle(p.period).toLowerCase()}`,
      employee_id: p.employee_id, payroll_id: p.id, created_by: me.id,
    })
  }
  await log(me, 'salary_paid', `${total}`, p.employee_id)
}

export async function startShift(me: Employee) {
  await db.insert('shifts', { employee_id: me.id, started_at: new Date().toISOString(), ended_at: null })
  await log(me, 'shift_start')
}

export async function endShift(me: Employee, shiftId: string) {
  await db.update('shifts', shiftId, { ended_at: new Date().toISOString() })
  await log(me, 'shift_end')
}

export const actionTitle: Record<string, string> = {
  register: 'зарегистрировался',
  shift_start: 'начал смену',
  shift_end: 'закончил смену',
  waybill_created: 'создал путевой лист',
  waybill_started: 'выехал в рейс',
  waybill_done: 'завершил рейс',
  waybill_approved: 'подтвердил путевой лист',
  waybill_cancelled: 'отменил путевой лист',
  salary_paid: 'выдал зарплату',
  employee_added: 'добавил сотрудника',
  employee_updated: 'изменил данные сотрудника',
  employee_approved: 'принял сотрудника',
  employee_fired: 'уволил сотрудника',
  employee_deleted: 'удалил сотрудника',
  password_reset: 'сбросил пароль',
  password_recovered: 'восстановил пароль через ВК',
  review_deleted: 'удалил отзыв',
  online_imported: 'загрузил онлайн из ЛК',
  warning: 'выдал выговор',
  warning_removed: 'снял выговор',
  absence: 'отметил отсутствие',
  transaction: 'добавил операцию',
  order_accepted: 'принял заказ клиента',
  order_rejected: 'отклонил заказ клиента',
  position_changed: 'изменил должность',
  fleet_added: 'добавил машину в автопарк',
  fleet_removed: 'убрал машину из автопарка',
  admin_granted: 'выдал права админа',
  admin_revoked: 'снял права админа',
}
