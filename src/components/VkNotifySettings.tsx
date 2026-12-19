// Settings card: notifications to the staff VK chat from the company community (sent by the database, see 0008_vk_notify.sql).
import { useState } from 'react'
import { db, useTable } from '../lib/store'
import { supabase } from '../lib/backend'
import { ErrorBox, Field, useAction } from './ui'

export interface VkNotify { enabled?: boolean; peer_id?: number; events?: Record<string, boolean> }

export const VK_EVENTS: [string, string][] = [
  ['order_new', '📦 Новый заказ клиента'],
  ['waybill_done', '🏁 Путевой лист выполнен, ждёт подтверждения'],
  ['waybill_approved', '✅ Рейс подтверждён'],
  ['review_new', '⭐ Новый отзыв'],
  ['announcement', '📢 Новое объявление'],
  ['quiz_passed', '🎓 Стажёр сдал тест по правилам'],
  ['warning', '⚠️ Выговор сотруднику'],
  ['salary_paid', '💰 Выдана зарплата'],
]
const GROUP_ID = 244041364

export default function VkNotifySettings() {
  const { rows: company } = useTable('company_info')
  const c = company[0]
  const saved = (c?.settings?.vk_notify ?? {}) as VkNotify
  const [v, setV] = useState<VkNotify>({ enabled: false, peer_id: 2000000001, ...saved, events: { ...(saved.events ?? {}) } })
  const [test, setTest] = useState('')
  const { busy, error, run } = useAction()
  if (!c) return null
  const on = (k: string) => v.events?.[k] !== false

  const save = () => run(async () => {
    await db.update('company_info', 1, { settings: { ...c.settings, vk_notify: v } })
  })
  const sendTest = () => run(async () => {
    if (!supabase) throw new Error('В демо-режиме уведомления не отправляются')
    setTest('Отправляю…')
    const { data: rid, error } = await supabase.rpc('vk_notify_test')
    if (error) throw new Error(error.message)
    if (!rid) { setTest('Не отправлено: ключ группы не найден в Vault (имя vk_group_token)'); return }
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const { data } = await supabase.rpc('vk_notify_result', { rid })
      const res = data as { pending?: boolean; status?: number; body?: string; error?: string } | null
      if (!res || res.pending) continue
      if (res.error) { setTest('Ошибка сети: ' + res.error); return }
      const body = (() => { try { return JSON.parse(res.body ?? '{}') } catch { return {} } })()
      if (body.error) {
        const code = body.error.error_code
        setTest(`ВК ответил ошибкой ${code}: ${body.error.error_msg}` + (code === 5 ? ' (неверный ключ)' : code === 917 || code === 7 ? ' (бота нет в беседе или неверный номер беседы)' : code === 901 ? ' (нет прав писать)' : ''))
      } else setTest('✅ Сообщение отправлено, проверьте беседу')
      return
    }
    setTest('Ответ ВК пока не пришёл, попробуйте ещё раз через минуту')
  })

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>🔔 Уведомления в беседу ВК</h2>
      <div className="muted small">
        Сообщения пишет <a href={`https://vk.com/club${GROUP_ID}`} target="_blank" rel="noreferrer">группа компании</a> в беседу сотрудников.
        Нужно: в группе включены сообщения и «Возможности ботов» с разрешением добавлять в беседы, группа добавлена в беседу,
        а ключ группы (право «Сообщения сообщества») сохранён в Supabase → Integrations → Vault → Secrets под именем <code>vk_group_token</code>.
      </div>
      <label className="check"><input type="checkbox" checked={!!v.enabled} onChange={e => setV({ ...v, enabled: e.target.checked })} /> Отправлять уведомления</label>
      <div className="grid g2" style={{ gap: 6 }}>
        {VK_EVENTS.map(([k, t]) => (
          <label key={k} className="check"><input type="checkbox" checked={on(k)} onChange={e => setV({ ...v, events: { ...v.events, [k]: e.target.checked } })} /> {t}</label>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={v.events?.waybill_image === true} onChange={e => setV({ ...v, events: { ...v.events, waybill_image: e.target.checked } })} />
        🖼 При подтверждении рейса отправлять картинку путевого листа (вместо текста «Рейс подтверждён»)
      </label>
      <div className="muted small">Для картинки в Supabase должна быть установлена функция <code>vk-waybill</code>, а у ключа группы должны быть права «Сообщения сообщества» и «Фотографии».</div>
      <div className="form" style={{ maxWidth: 420 }}>
        <Field label="Номер беседы (peer_id)">
          <input type="number" value={v.peer_id ?? 2000000001} onChange={e => setV({ ...v, peer_id: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="muted small">Первая беседа, куда добавили группу, обычно 2000000001, вторая 2000000002 и так далее.</div>
      <ErrorBox error={error} />
      {test && <div className="note small">{test}</div>}
      <div className="row">
        <button className="primary" disabled={busy} onClick={save}>Сохранить</button>
        <button disabled={busy} onClick={sendTest}>Отправить тестовое сообщение</button>
      </div>
    </div>
  )
}
