// Announcements on the main page: leadership (permission "company") posts, everyone on staff reads.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { log } from '../lib/actions'
import { fmtDateTime } from '../lib/calc'
import type { Announcement } from '../lib/types'
import { ErrorBox, Field, Modal, useAction, useEmployees } from './ui'

const SHOWN = 3

export default function Announcements() {
  const { can } = useAuth()
  const { rows } = useTable('announcements')
  const { name } = useEmployees()
  const [all, setAll] = useState(false)
  const [edit, setEdit] = useState<Partial<Announcement> | null>(null)
  const { busy, error, run } = useAction()
  const canPost = can('company')
  const list = [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))
  if (!list.length && !canPost) return null
  const shown = all ? list : list.slice(0, SHOWN)

  return (
    <div className="card stack announce">
      <div className="row between">
        <h2 style={{ margin: 0 }}>📢 Объявления</h2>
        {canPost && <button className="ghost small" onClick={() => setEdit({ title: '', body: '', pinned: false, to_vk: true })}>+ Объявление</button>}
      </div>
      <ErrorBox error={error} />
      {list.length === 0 && <div className="muted">Объявлений пока нет. Напишите первое: его увидят все сотрудники на главной.</div>}
      {shown.map(a => (
        <div key={a.id} className={'announce-item' + (a.pinned ? ' pinned' : '')}>
          <div className="row between">
            <b>{a.pinned && '📌 '}{a.title}</b>
            {canPost && (
              <div className="row" style={{ gap: 4 }}>
                <button className="ghost small" title={a.pinned ? 'Открепить' : 'Закрепить сверху'} disabled={busy} onClick={() => run(() => db.update('announcements', a.id, { pinned: !a.pinned }))}>{a.pinned ? 'Открепить' : '📌'}</button>
                <button className="ghost small" onClick={() => setEdit(a)}>Изменить</button>
                <button className="ghost small" disabled={busy} onClick={() => run(() => db.remove('announcements', a.id))}>✕</button>
              </div>
            )}
          </div>
          {a.body && <div className="announce-body">{a.body}</div>}
          <div className="muted small">{a.created_by ? name(a.created_by) : 'Руководство'} · {fmtDateTime(a.created_at)}</div>
        </div>
      ))}
      {list.length > SHOWN && <div><button className="ghost small" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Все объявления (${list.length})`}</button></div>}
      {edit && <EditAnnouncement value={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function EditAnnouncement({ value, onClose }: { value: Partial<Announcement>; onClose: () => void }) {
  const { me } = useAuth()
  const [a, setA] = useState(value)
  const { busy, error, run } = useAction()
  const isNew = !value.id
  const save = () => run(async () => {
    const title = a.title?.trim() ?? ''
    if (!title) throw new Error('Напишите заголовок')
    if (isNew) {
      await db.insert('announcements', { title, body: a.body?.trim() ?? '', pinned: !!a.pinned, to_vk: !!a.to_vk, created_by: me?.id ?? null, created_at: new Date().toISOString() })
      await log(me, 'announcement', title)
    } else {
      await db.update('announcements', value.id!, { title, body: a.body?.trim() ?? '', pinned: !!a.pinned })
    }
    onClose()
  })
  return (
    <Modal title={isNew ? 'Новое объявление' : 'Объявление'} onClose={onClose}>
      <div className="form">
        <Field label="Заголовок" wide><input value={a.title ?? ''} maxLength={200} onChange={e => setA({ ...a, title: e.target.value })} placeholder="Например: собрание в субботу в 18:00" /></Field>
        <Field label="Текст" wide><textarea rows={6} value={a.body ?? ''} maxLength={4000} onChange={e => setA({ ...a, body: e.target.value })} /></Field>
      </div>
      <div className="stack mt" style={{ gap: 6 }}>
        <label className="check"><input type="checkbox" checked={!!a.pinned} onChange={e => setA({ ...a, pinned: e.target.checked })} /> 📌 Закрепить сверху</label>
        {isNew && <label className="check"><input type="checkbox" checked={!!a.to_vk} onChange={e => setA({ ...a, to_vk: e.target.checked })} /> Продублировать в беседу ВК (если уведомления включены)</label>}
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={save}>{isNew ? 'Опубликовать' : 'Сохранить'}</button>
      </div>
    </Modal>
  )
}
