import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useTable } from '../lib/store'
import { driversOf, fmtDateTime, money, statusTitle } from '../lib/calc'
import type { WaybillStatus } from '../lib/types'
import { useEmployees } from '../components/ui'

export const statusBadge: Record<WaybillStatus, string> = {
  planned: 'badge', in_progress: 'badge blue', done: 'badge yellow', approved: 'badge green', cancelled: 'badge red',
}

export default function Waybills() {
  const { me } = useAuth()
  const { rows: waybills } = useTable('waybills')
  const { name } = useEmployees()
  const nav = useNavigate()
  const [status, setStatus] = useState<'' | WaybillStatus>('')
  const [mine, setMine] = useState(false)

  const list = waybills
    .filter(w => !status || w.status === status)
    .filter(w => !mine || driversOf(w).includes(me?.id ?? ''))
    .sort((a, b) => b.number - a.number)

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>Путевые листы</h1>
        <button className="primary" onClick={() => nav('/waybills/new')}>+ Новый путевой лист</button>
      </div>
      <div className="row">
        <select style={{ width: 'auto' }} value={status} onChange={e => setStatus(e.target.value as WaybillStatus | '')}>
          <option value="">Все статусы</option>
          {Object.entries(statusTitle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> Только мои</label>
      </div>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>№</th><th>Маршрут</th><th>Груз / клиент</th><th>Водитель</th><th>Км</th><th>Стоимость</th><th>Премия</th><th>Статус</th><th>Создан</th></tr></thead>
          <tbody>
            {list.map(w => (
              <tr key={w.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/waybills/${w.id}`)}>
                <td><Link to={`/waybills/${w.id}`}>№{w.number}</Link></td>
                <td>{w.from_label || '?'} → {w.to_label || '?'}</td>
                <td>{w.cargo || '—'}{w.client && <div className="muted small">{w.client}</div>}</td>
                <td>{driversOf(w).map(name).join(', ') || '—'}</td>
                <td>{w.distance_km}</td>
                <td className="nowrap">{money(w.price)}</td>
                <td className="nowrap">{w.bonus ? money(w.bonus) : '—'}</td>
                <td><span className={statusBadge[w.status]}>{statusTitle[w.status]}</span></td>
                <td className="nowrap muted">{fmtDateTime(w.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">Путевых листов пока нет</div>}
      </div>
    </div>
  )
}
