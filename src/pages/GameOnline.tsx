// Weekly in-game online, pasted from the game's leader panel (ЛК → Панель лидера → таблица сотрудников).
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDate, today } from '../lib/calc'
import type { Employee } from '../lib/types'
import { ErrorBox, Field, Modal, useAction, useEmployees } from '../components/ui'
import { fmtMinutes, parseLeaderPanel, weekStart } from '../lib/online'

const findEmployee = (employees: Employee[], nick: string) =>
  employees.find(e => e.nickname.toLowerCase() === nick.toLowerCase())

export default function GameOnline() {
  const { can } = useAuth()
  const { rows } = useTable('game_online')
  const { rows: positions } = useTable('positions')
  const { employees } = useEmployees()
  const [importing, setImporting] = useState(false)
  const [minOnline, setMinOnline] = useState(() => Number(localStorage.getItem('gd-min-online') || 300))
  const weeks = [...new Set(rows.map(r => r.week_start))].sort().reverse()
  const [week, setWeek] = useState('')
  const shown = week || weeks[0] || ''
  const list = rows.filter(r => r.week_start === shown).sort((a, b) => b.minutes - a.minutes)
  const missing = employees.filter(e => e.status === 'active' && !list.some(r => r.nickname.toLowerCase() === e.nickname.toLowerCase()))
  const posName = (e?: Employee) => positions.find(p => p.id === e?.position_id)?.name ?? ''

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between">
        <div className="row">
          {weeks.length > 0 && (
            <select value={shown} onChange={e => setWeek(e.target.value)}>
              {weeks.map(w => <option key={w} value={w}>Неделя с {fmtDate(w)}</option>)}
            </select>
          )}
          <label className="row nowrap small muted">Норма в неделю, мин:
            <input type="number" min={0} step={30} value={minOnline} style={{ width: 90 }}
              onChange={e => { setMinOnline(Number(e.target.value)); localStorage.setItem('gd-min-online', e.target.value) }} />
          </label>
        </div>
        {can('attendance') && <button className="primary" onClick={() => setImporting(true)}>📥 Импорт из ЛК</button>}
      </div>
      {list.length === 0 ? (
        <div className="card empty">
          Данных пока нет. Откройте ЛК → «Панель лидера», выделите таблицу сотрудников мышкой от первого ника до последней даты,
          скопируйте (Ctrl+C) и нажмите «Импорт из ЛК».
        </div>
      ) : (
        <div className="card table-wrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Ник</th><th>Звание в игре</th><th>Должность у нас</th><th>Онлайн за неделю</th><th>Последний вход</th></tr></thead>
            <tbody>
              {list.map(r => {
                const e = employees.find(x => x.id === r.employee_id) ?? findEmployee(employees, r.nickname)
                const ourPos = posName(e)
                const rankName = r.game_rank.replace(/\s*\[.*\]\s*$/, '')
                const differs = !!e && !!ourPos && rankName.toLowerCase() !== ourPos.toLowerCase()
                const low = r.minutes < minOnline
                return (
                  <tr key={r.id}>
                    <td><b>{r.nickname}</b>{!e && <span className="badge yellow" style={{ marginLeft: 6 }}>нет у нас</span>}</td>
                    <td className="muted">{r.game_rank || '—'}</td>
                    <td>{ourPos || '—'}{differs && <span className="badge red" style={{ marginLeft: 6 }} title="Звание в игре и должность на сайте отличаются">не совпадает</span>}</td>
                    <td className="nowrap">
                      <span className={low ? 'neg' : 'pos'}><b>{fmtMinutes(r.minutes)}</b></span>
                      <span className="online-bar"><i style={{ width: `${Math.min(100, minOnline ? (r.minutes / minOnline) * 100 : 100)}%` }} className={low ? 'low' : ''} /></span>
                    </td>
                    <td className="nowrap muted">{r.last_login ? fmtDate(r.last_login) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 0 && missing.length > 0 && (
        <div className="note small">Есть у нас, но нет в таблице игры: {missing.map(e => e.nickname).join(', ')}</div>
      )}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </div>
  )
}

function ImportModal({ onClose }: { onClose: () => void }) {
  const { me } = useAuth()
  const { rows } = useTable('game_online')
  const { employees } = useEmployees()
  const [text, setText] = useState('')
  const [day, setDay] = useState(today())
  const { busy, error, run } = useAction()
  const parsed = parseLeaderPanel(text)
  const ws = weekStart(day)
  const save = () => run(async () => {
    if (!parsed.length) throw new Error('Не нашёл ни одной строки с ником вида Имя_Фамилия')
    for (const old of rows.filter(r => r.week_start === ws)) await db.remove('game_online', old.id)
    for (const p of parsed) {
      await db.insert('game_online', { ...p, week_start: ws, employee_id: findEmployee(employees, p.nickname)?.id ?? null, imported_by: me?.id ?? null })
    }
    await log(me, 'online_imported', `${parsed.length} чел., неделя с ${fmtDate(ws)}`)
    onClose()
  })
  return (
    <Modal title="Импорт онлайна из ЛК" onClose={onClose}>
      <div className="stack">
        <div className="muted small">
          ЛК игры → «Панель лидера». Выделите таблицу сотрудников мышкой (от первого ника до последней даты), нажмите Ctrl+C и вставьте сюда.
        </div>
        <textarea rows={8} value={text} onChange={e => setText(e.target.value)} placeholder={'Roma_Kudan\tДиректор [Рук-во ТК]\t57 мин.\t7.12.2026'} className="mono" />
        <Field label="Дата выгрузки (неделя считается с понедельника)"><input type="date" value={day} onChange={e => setDay(e.target.value)} /></Field>
        {parsed.length > 0 && (
          <div className="small">
            Найдено <b>{parsed.length}</b> строк за неделю с {fmtDate(ws)}.{' '}
            {rows.some(r => r.week_start === ws) && <span className="neg">Данные этой недели будут заменены. </span>}
            Не найдены у нас: {parsed.filter(p => !findEmployee(employees, p.nickname)).map(p => p.nickname).join(', ') || 'нет'}.
            <div className="muted" style={{ marginTop: 4 }}>
              {parsed.slice(0, 3).map(p => `${p.nickname}: ${fmtMinutes(p.minutes)}`).join(' · ')}{parsed.length > 3 ? ' …' : ''}
            </div>
          </div>
        )}
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy || !parsed.length} onClick={save}>Загрузить</button>
      </div>
    </Modal>
  )
}
