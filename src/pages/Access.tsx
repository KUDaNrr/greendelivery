// Directors' menu: who holds which position, who is an admin, what each position may do.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { accessTitle, money } from '../lib/calc'
import { PERMS, type Employee, type Perm, type Position } from '../lib/types'
import { Avatar, ErrorBox, PageHead, useAction } from '../components/ui'

export default function Access() {
  const [tab, setTab] = useState<'people' | 'positions'>('people')
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead title="Права доступа" sub="Назначение должностей, админов и того, что может каждая должность" />
      <div className="tabs" style={{ alignSelf: 'flex-start' }}>
        <button className={tab === 'people' ? 'on' : ''} onClick={() => setTab('people')}>👥 Сотрудники</button>
        <button className={tab === 'positions' ? 'on' : ''} onClick={() => setTab('positions')}>🧩 Должности и их права</button>
      </div>
      {tab === 'people' ? <People /> : <Positions />}
    </div>
  )
}

function People() {
  const { me } = useAuth()
  const { rows: employees } = useTable('employees')
  const { rows: positions } = useTable('positions')
  const { busy, error, run } = useAction()
  const sorted = [...positions].sort((a, b) => a.sort - b.sort)
  const posOf = (e: Employee) => positions.find(p => p.id === e.position_id)
  const amAdmin = !!me?.is_admin
  // Only admins may change their own position or touch admins (the database enforces this too).
  const locked = (e: Employee) => !amAdmin && (e.id === me?.id || e.is_admin)
  const list = employees.filter(e => e.status === 'active')
    .sort((a, b) => (posOf(a)?.sort ?? 99) - (posOf(b)?.sort ?? 99) || a.nickname.localeCompare(b.nickname))

  const setPos = (e: Employee, id: string) => run(async () => {
    await db.update('employees', e.id, { position_id: id || null })
    await log(me, 'position_changed', positions.find(p => p.id === id)?.name ?? '—', e.id)
  })
  const setAdmin = (e: Employee, v: boolean) => run(async () => {
    if (e.id === me?.id && !v && !confirmSelf()) return
    await db.update('employees', e.id, { is_admin: v })
    await log(me, v ? 'admin_granted' : 'admin_revoked', '', e.id)
  })

  return (
    <>
      <ErrorBox error={error} />
      <div className="note small">«Админ» получает все права на сайте и в приложении, независимо от должности. Давайте его только тем, кому доверяете настройки. Менять свою должность, назначать админов и менять данные админов может только админ.</div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Сотрудник</th><th>Должность</th><th>Что может</th><th>Админ</th></tr></thead>
          <tbody>
            {list.map(e => {
              const p = posOf(e)
              const perms = e.is_admin ? PERMS.map(x => x.key) : p?.permissions ?? []
              return (
                <tr key={e.id}>
                  <td><div className="row nowrap"><Avatar e={e} /><b>{e.nickname}</b></div></td>
                  <td style={{ minWidth: 220 }}>
                    <select disabled={busy || locked(e)} title={locked(e) ? (e.is_admin ? 'Должность админа меняет только админ' : 'Свою должность может менять только админ') : undefined} value={e.position_id ?? ''} onChange={x => setPos(e, x.target.value)}>
                      <option value="">—</option>
                      {sorted.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td className="small" style={{ minWidth: 300 }}>
                    {perms.length === 0 ? <span className="muted">Только своё: рейсы, зарплата</span>
                      : <div className="row" style={{ gap: 4 }}>{perms.map(k => <span key={k} className="badge blue">{PERMS.find(x => x.key === k)?.title}</span>)}</div>}
                  </td>
                  <td><label className="check"><input type="checkbox" disabled={busy || !amAdmin} title={amAdmin ? undefined : 'Назначать админов может только админ'} checked={e.is_admin} onChange={x => setAdmin(e, x.target.checked)} /> {e.is_admin ? <span className="badge green">админ</span> : ''}</label></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

// A guard against removing your own admin flag by accident (rendered as an in-page check, no browser dialogs).
let selfConfirmed = false
function confirmSelf() {
  if (selfConfirmed) return true
  selfConfirmed = true
  throw new Error('Вы снимаете админа с самого себя. Нажмите ещё раз, если уверены.')
}

function Positions() {
  const { rows: positions } = useTable('positions')
  const { busy, error, run } = useAction()
  const [np, setNp] = useState<Partial<Position>>({ name: '', salary: 100000, access: 'employee', permissions: [] })
  const sorted = [...positions].sort((a, b) => a.sort - b.sort)

  const toggle = (p: Position, k: Perm) => run(() => db.update('positions', p.id, {
    permissions: p.permissions.includes(k) ? p.permissions.filter(x => x !== k) : [...p.permissions, k],
  }))
  const upd = (p: Position, patch: Partial<Position>) => run(() => db.update('positions', p.id, patch))

  return (
    <>
      <ErrorBox error={error} />
      <div className="card table-wrap">
        <table className="perm-grid">
          <thead>
            <tr>
              <th>Должность</th><th>Оклад</th><th>На странице «О компании»</th>
              {PERMS.map(k => <th key={k.key} title={k.hint}>{k.title}</th>)}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(p => (
              <tr key={p.id}>
                <td style={{ minWidth: 170 }}><input defaultValue={p.name} onBlur={e => e.target.value !== p.name && upd(p, { name: e.target.value })} /></td>
                <td style={{ minWidth: 100 }}><input type="number" defaultValue={p.salary} onBlur={e => Number(e.target.value) !== p.salary && upd(p, { salary: Number(e.target.value) })} title={money(p.salary)} /></td>
                <td style={{ minWidth: 130 }}>
                  <select value={p.access} onChange={e => upd(p, { access: e.target.value as Position['access'] })}>
                    <option value="leader">{accessTitle.leader}</option>
                    <option value="manager">{accessTitle.manager}</option>
                    <option value="employee">Не показывать</option>
                  </select>
                </td>
                {PERMS.map(k => (
                  <td key={k.key}><input type="checkbox" disabled={busy} checked={p.permissions.includes(k.key)} onChange={() => toggle(p, k.key)} title={k.hint} /></td>
                ))}
                <td><button className="ghost" disabled={busy} onClick={() => run(() => db.remove('positions', p.id))}>✕</button></td>
              </tr>
            ))}
            <tr>
              <td><input placeholder="Новая должность" value={np.name} onChange={e => setNp({ ...np, name: e.target.value })} /></td>
              <td><input type="number" value={np.salary} onChange={e => setNp({ ...np, salary: Number(e.target.value) })} /></td>
              <td colSpan={PERMS.length + 1}></td>
              <td><button className="primary" disabled={busy || !np.name} onClick={() => run(async () => {
                await db.insert('positions', { ...np, sort: Math.max(0, ...positions.map(p => p.sort)) + 1 })
                setNp({ name: '', salary: 100000, access: 'employee', permissions: [] })
              })}>+</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="card small">
        <h3>Что значит каждое право</h3>
        <div className="grid g3">{PERMS.map(k => <div key={k.key}><b>{k.title}</b><div className="muted">{k.hint}</div></div>)}</div>
      </div>
    </>
  )
}
