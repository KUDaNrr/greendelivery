import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/backend'
import { db, useTable } from '../lib/store'
import type { CompanyInfo, LinkItem } from '../lib/types'
import { Avatar, ErrorBox, Field, Modal, useAction } from '../components/ui'
import { AppDownloadButton } from '../components/AppDownload'

interface Leader { id: string; nickname: string; full_name: string; vk_url: string; vk_id: number | null; avatar_url: string; position: string; sort: number }

function useLeadership(): Leader[] {
  const { rows: employees } = useTable('employees')
  const { rows: positions } = useTable('positions')
  const [remote, setRemote] = useState<Leader[] | null>(null)
  useEffect(() => {
    if (!supabase) return
    supabase.from('public_leadership').select('*').then(({ data }) => setRemote((data ?? []) as Leader[]))
  }, [employees])
  if (remote) return [...remote].sort((a, b) => a.sort - b.sort)
  return employees.flatMap(e => {
    const p = positions.find(p => p.id === e.position_id)
    return e.status === 'active' && p && p.access !== 'employee' ? [{ ...e, position: p.name, sort: p.sort }] : []
  }).sort((a, b) => a.sort - b.sort)
}

export default function About() {
  const { can } = useAuth()
  const { rows } = useTable('company_info')
  const leaders = useLeadership()
  const [edit, setEdit] = useState(false)
  const c = rows[0]
  if (!c) return <div className="empty">Загрузка…</div>

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="truck">🚚</div>
        <div className="row between" style={{ position: 'relative' }}>
        <div>
          <h1>{c.name}</h1>
          <div className="sub">{c.slogan}</div>
        </div>
        <div className="row">
          {c.settings?.show_app !== false && <AppDownloadButton />}
          {can('company') && <button onClick={() => setEdit(true)}>Изменить</button>}
        </div>
        </div>
      </div>
      <div className="grid g2">
        <div className="card lift">
          <h2>🚚 О компании</h2>
          <div style={{ whiteSpace: 'pre-wrap' }}>{c.about}</div>
        </div>
        <div className="card lift">
          <h2>💬 Связь с нами</h2>
          <div className="stack">
            {c.links.map((l, i) => <a key={i} className="btn" href={l.url} target="_blank" rel="noreferrer">🔗 {l.title}</a>)}
            {c.links.length === 0 && <div className="muted">Ссылки не указаны</div>}
          </div>
        </div>
      </div>
      <div className="card">
        <h2>👔 Руководство</h2>
        <div className="grid g4">
          {leaders.map(l => {
            const vk = l.vk_url || (l.vk_id ? `https://vk.com/id${l.vk_id}` : '')
            return (
              <div key={l.id} className="person">
                <Avatar e={l} lg />
                <div>
                  <b>{l.nickname}</b>
                  <div className="small">{l.position}</div>
                  {l.full_name && <div className="muted small">{l.full_name}</div>}
                  {vk && <a className="small" href={vk} target="_blank" rel="noreferrer">Написать в ВК</a>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {edit && <CompanyModal c={c} onClose={() => setEdit(false)} />}
    </div>
  )
}

function CompanyModal({ c, onClose }: { c: CompanyInfo; onClose: () => void }) {
  const [v, setV] = useState(c)
  const { busy, error, run } = useAction()
  const setLink = (i: number, p: Partial<LinkItem>) => setV({ ...v, links: v.links.map((l, j) => (j === i ? { ...l, ...p } : l)) })
  return (
    <Modal title="Информация о компании" onClose={onClose}>
      <div className="form">
        <Field label="Название"><input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Слоган"><input value={v.slogan} onChange={e => setV({ ...v, slogan: e.target.value })} /></Field>
        <Field label="О компании" wide><textarea rows={6} value={v.about} onChange={e => setV({ ...v, about: e.target.value })} /></Field>
        <label className="check wide"><input type="checkbox" checked={v.settings?.show_app !== false} onChange={e => setV({ ...v, settings: { ...v.settings, show_app: e.target.checked } })} /> Показывать кнопку «Наше приложение»</label>
        <div className="wide stack">
          <div className="muted small">Ссылки для связи</div>
          {v.links.map((l, i) => (
            <div key={i} className="row">
              <input style={{ flex: 1 }} placeholder="Название" value={l.title} onChange={e => setLink(i, { title: e.target.value })} />
              <input style={{ flex: 2 }} placeholder="https://" value={l.url} onChange={e => setLink(i, { url: e.target.value })} />
              <button className="ghost" onClick={() => setV({ ...v, links: v.links.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <div><button className="ghost" onClick={() => setV({ ...v, links: [...v.links, { title: '', url: '' }] })}>+ Ссылка</button></div>
        </div>
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={() => run(async () => {
          await db.update('company_info', 1, { name: v.name, slogan: v.slogan, about: v.about, links: v.links.filter(l => l.url), settings: v.settings, updated_at: new Date().toISOString() })
          onClose()
        })}>Сохранить</button>
      </div>
    </Modal>
  )
}
