import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDate, money, today } from '../lib/calc'
import type { Employee } from '../lib/types'
import { Avatar, ErrorBox, Field, Modal, useAction } from '../components/ui'
import { useDriverRatings } from '../components/HonorBoard'
import Promotions from '../components/Promotions'
import { ResetPassword } from '../components/Passwords'

const vkLink = (e: Employee) => e.vk_url || (e.vk_id ? `https://vk.com/id${e.vk_id}` : '')

export default function Staff() {
  const { can, me } = useAuth()
  const { rows: employees } = useTable('employees')
  const { rows: positions } = useTable('positions')
  const [q, setQ] = useState('')
  const [showFired, setShowFired] = useState(false)
  const ratings = useDriverRatings()
  const [edit, setEdit] = useState<Partial<Employee> | null>(null)
  const { error, run } = useAction()
  const manager = can('staff')
  const canRoles = can('roles')
  const protectedEmp = (e: Employee) => (!me?.is_admin && e.is_admin) || (!canRoles && !!posOf(e)?.permissions?.includes('roles'))
  const posOf = (e: Employee) => positions.find(p => p.id === e.position_id)

  const pending = employees.filter(e => e.link_status === 'pending' || e.status === 'pending')
  const list = employees
    .filter(e => e.status === 'active' || (showFired && e.status === 'fired'))
    .filter(e => !q || `${e.nickname} ${e.full_name} ${posOf(e)?.name}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (posOf(a)?.sort ?? 99) - (posOf(b)?.sort ?? 99) || a.nickname.localeCompare(b.nickname))

  const setWarnings = (e: Employee, n: number) => run(async () => {
    await db.update('employees', e.id, { warnings: n })
    await log(me, n > e.warnings ? 'warning' : 'warning_removed', `${n}/3`, e.id)
  })
  const approve = (e: Employee) => run(async () => {
    await db.update('employees', e.id, { link_status: 'linked', status: 'active', position_id: e.position_id ?? positions.find(p => p.name === 'Стажёр')?.id ?? null })
    await log(me, 'employee_approved', e.nickname, e.id)
  })
  const reject = (e: Employee) => run(async () => {
    if (e.status === 'pending') await db.remove('employees', e.id)
    else await db.update('employees', e.id, { user_id: null, link_status: 'none' })
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>Сотрудники <span className="muted">({employees.filter(e => e.status === 'active').length})</span></h1>
        {manager && <button className="primary" onClick={() => setEdit({ status: 'active', warnings: 0, hired_at: today() })}>+ Добавить</button>}
      </div>
      <ErrorBox error={error} />

      {(manager || canRoles) && <Promotions />}

      {manager && pending.length > 0 && (
        <div className="card">
          <h2>Заявки ({pending.length})</h2>
          <table><tbody>
            {pending.map(e => (
              <tr key={e.id}>
                <td><div className="row"><Avatar e={e} /><b>{e.nickname}</b></div></td>
                <td>{e.full_name}</td>
                <td>{e.status === 'pending' ? <span className="badge yellow">Новый кандидат</span> : <span className="badge blue">Привязка ВК к сотруднику</span>}</td>
                <td>{vkLink(e) && <a href={vkLink(e)} target="_blank" rel="noreferrer">ВК</a>}</td>
                <td className="right nowrap">
                  <button className="primary" onClick={() => approve(e)}>Принять</button>{' '}
                  <button className="danger" onClick={() => reject(e)}>Отклонить</button>
                </td>
              </tr>
            ))}
          </tbody></table>
        </div>
      )}

      <div className="row">
        <input style={{ maxWidth: 320 }} placeholder="Поиск по нику, ФИО, должности…" value={q} onChange={e => setQ(e.target.value)} />
        {manager && <label className="check"><input type="checkbox" checked={showFired} onChange={e => setShowFired(e.target.checked)} /> Показать уволенных</label>}
      </div>

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr>
            <th>Ник</th><th>ФИО</th><th>Должность</th><th>ВК</th><th>Выговоры</th><th>Рейтинг</th><th>Оклад</th><th>В штате с</th>{manager && <th></th>}
          </tr></thead>
          <tbody>
            {list.map(e => {
              const p = posOf(e)
              return (
                <tr key={e.id} style={e.status === 'fired' ? { opacity: .5 } : undefined}>
                  <td><div className="row nowrap"><Avatar e={e} /><b>{e.nickname}</b>{e.link_status === 'linked' && <span title="Аккаунт привязан" className="small">✅</span>}</div></td>
                  <td>{e.full_name || <span className="muted">—</span>}</td>
                  <td>{p?.name ?? '—'} {e.status === 'fired' && <span className="badge red">уволен</span>}</td>
                  <td>{vkLink(e) ? <a href={vkLink(e)} target="_blank" rel="noreferrer">профиль</a> : <span className="muted small">{e.note.replace('ВК: ', '') || '—'}</span>}</td>
                  <td className="nowrap">
                    <span className={e.warnings ? 'neg' : 'muted'}>{e.warnings}/3</span>
                    {manager && e.status === 'active' && <>
                      {' '}<button className="ghost" title="Выдать выговор" disabled={e.warnings >= 3} onClick={() => setWarnings(e, e.warnings + 1)}>＋</button>
                      <button className="ghost" title="Снять выговор" disabled={e.warnings <= 0} onClick={() => setWarnings(e, e.warnings - 1)}>－</button>
                    </>}
                  </td>
                  <td className="nowrap">{ratings.get(e.id) ? <span className="gold" title={`${ratings.get(e.id)!.count} отз.`}>★ {ratings.get(e.id)!.avg.toFixed(1)}</span> : <span className="muted">—</span>}</td>
                  <td className="nowrap">{p ? money(p.salary) : '—'}</td>
                  <td className="nowrap">{fmtDate(e.hired_at)}</td>
                  {manager && <td className="right">{!protectedEmp(e) && <button className="ghost" onClick={() => setEdit(e)}>Изменить</button>}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">Никого не найдено</div>}
      </div>

      {edit && <EmployeeModal value={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function EmployeeModal({ value, onClose }: { value: Partial<Employee>; onClose: () => void }) {
  const { me, can } = useAuth()
  const { rows: positions } = useTable('positions')
  const [e, setE] = useState(value)
  const { busy, error, run } = useAction()
  const set = (patch: Partial<Employee>) => setE({ ...e, ...patch })
  const isNew = !value.id
  const self = !!value.id && value.id === me?.id
  const canRoles = can('roles') && (!!me?.is_admin || !self)
  const trainee = positions.find(p => p.name === 'Стажёр')

  const [confirmDel, setConfirmDel] = useState(false)
  const remove = () => run(async () => {
    await log(me, 'employee_deleted', value.nickname ?? '', null)
    await db.remove('employees', value.id!)
    onClose()
  })

  const save = () => run(async () => {
    const data = {
      nickname: e.nickname?.trim(), full_name: e.full_name ?? '',
      position_id: canRoles ? e.position_id ?? null : isNew ? trainee?.id ?? null : value.position_id ?? null,
      vk_url: e.vk_url ?? '', warnings: e.warnings ?? 0, status: e.status ?? 'active',
      hired_at: e.hired_at ?? today(), note: e.note ?? '',
    }
    if (!data.nickname) throw new Error('Укажите ник')
    if (isNew) {
      const r = await db.insert('employees', { ...data, link_status: 'none' })
      await log(me, 'employee_added', r.nickname, r.id)
    } else {
      await db.update('employees', value.id!, data)
      const fired = value.status !== 'fired' && data.status === 'fired'
      await log(me, fired ? 'employee_fired' : 'employee_updated', data.nickname, value.id)
    }
    onClose()
  })

  return (
    <Modal title={isNew ? 'Новый сотрудник' : `Сотрудник ${value.nickname}`} onClose={onClose}>
      <div className="form">
        <Field label="Игровой ник"><input value={e.nickname ?? ''} onChange={x => set({ nickname: x.target.value })} placeholder="Ivan_Ivanov" /></Field>
        <Field label="ФИО персонажа"><input value={e.full_name ?? ''} onChange={x => set({ full_name: x.target.value })} /></Field>
        <Field label="Должность">
          {canRoles ? (
            <select value={e.position_id ?? ''} onChange={x => set({ position_id: x.target.value || null })}>
              <option value="">—</option>
              {[...positions].sort((a, b) => a.sort - b.sort).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : (
            <input disabled value={(isNew ? trainee?.name : positions.find(p => p.id === value.position_id)?.name) ?? '—'}
              title={self ? 'Свою должность может менять только админ' : 'Должности назначает директор в меню «Права доступа»'} />
          )}
        </Field>
        <Field label="Ссылка на ВК"><input value={e.vk_url ?? ''} onChange={x => set({ vk_url: x.target.value })} placeholder="https://vk.com/..." /></Field>
        <Field label="Выговоры"><input type="number" min={0} max={3} value={e.warnings ?? 0} onChange={x => set({ warnings: Number(x.target.value) })} /></Field>
        <Field label="В штате с"><input type="date" value={e.hired_at ?? ''} onChange={x => set({ hired_at: x.target.value })} /></Field>
        <Field label="Статус">
          <select disabled={self && !me?.is_admin} value={e.status} onChange={x => set({ status: x.target.value as Employee['status'] })}>
            <option value="active">Работает</option>
            <option value="fired">Уволен</option>
            {value.status === 'pending' && <option value="pending">Кандидат</option>}
          </select>
        </Field>
        <Field label="Заметка" wide><textarea rows={2} value={e.note ?? ''} onChange={x => set({ note: x.target.value })} /></Field>
      </div>
      {!isNew && value.user_id && !self && (can('roles') || me?.is_admin) && (!value.is_admin || me?.is_admin) && (
        <div className="mt"><ResetPassword employee={value} /></div>
      )}
      {!isNew && value.link_status === 'linked' && (
        <div className="row mt">
          <span className="muted small">Аккаунт ВК привязан.</span>
          <button className="ghost small" onClick={() => run(async () => { await db.update('employees', value.id!, { user_id: null, link_status: 'none' }); onClose() })}>Отвязать</button>
        </div>
      )}
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt between">
        <div>
          {!isNew && canRoles && value.id !== me?.id && (
            confirmDel ? (
              <div className="row">
                <span className="small" style={{ color: 'var(--red)' }}>Удалить {value.nickname} навсегда?</span>
                <button className="danger" disabled={busy} onClick={remove}>Да, удалить</button>
                <button className="ghost" onClick={() => setConfirmDel(false)}>Нет</button>
              </div>
            ) : <button className="danger" onClick={() => setConfirmDel(true)} title="Полностью убрать сотрудника из базы">🗑 Удалить сотрудника</button>
          )}
        </div>
        <div className="row">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
        </div>
      </div>
      {!isNew && canRoles && !confirmDel && <div className="muted small mt">Удаление стирает сотрудника, его смены, выговоры и выплаты. Путевые листы и операции останутся без имени. Чтобы сохранить историю, лучше поставить статус «Уволен».</div>}
    </Modal>
  )
}
