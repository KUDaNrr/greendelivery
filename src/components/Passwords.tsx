// Passwords: change your own (profile), and leadership sets a new one for an employee who forgot it.
// Accounts have no real e-mail, so recovery goes through leadership (see 0011_reset_password.sql).
import { useState } from 'react'
import { supabase } from '../lib/backend'
import { ErrorBox, Field, Modal, useAction } from './ui'
import type { Employee } from '../lib/types'

export function ChangePasswordButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="ghost small" onClick={() => setOpen(true)} title="Сменить пароль">🔑 Пароль</button>
      {open && <ChangePasswordModal onClose={() => setOpen(false)} />}
    </>
  )
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [done, setDone] = useState(false)
  const { busy, error, run } = useAction()
  const save = () => run(async () => {
    if (!supabase) throw new Error('В демо-режиме пароль не меняется')
    if (p1.length < 6) throw new Error('Пароль слишком короткий (минимум 6 символов)')
    if (p1 !== p2) throw new Error('Пароли не совпадают')
    const { error } = await supabase.auth.updateUser({ password: p1 })
    if (error) throw new Error(/same|different/i.test(error.message) ? 'Новый пароль совпадает со старым' : error.message)
    setDone(true)
  })
  return (
    <Modal title="Сменить пароль" onClose={onClose}>
      {done ? (
        <div className="stack">
          <div>✅ Пароль изменён. В следующий раз входите с новым.</div>
          <div className="row"><button className="primary" onClick={onClose}>Готово</button></div>
        </div>
      ) : (
        <form className="form" onSubmit={e => { e.preventDefault(); save() }}>
          <Field label="Новый пароль" wide><input type="password" minLength={6} autoComplete="new-password" value={p1} onChange={e => setP1(e.target.value)} /></Field>
          <Field label="Повторите пароль" wide><input type="password" minLength={6} autoComplete="new-password" value={p2} onChange={e => setP2(e.target.value)} /></Field>
          <div className="wide muted small">Не используйте пароль от игры.</div>
          <div className="wide"><ErrorBox error={error} /></div>
          <div className="wide row"><button className="primary" disabled={busy}>Сохранить</button><button type="button" className="ghost" onClick={onClose}>Отмена</button></div>
        </form>
      )}
    </Modal>
  )
}

/** In the employee card: leadership sets a temporary password for someone who forgot theirs */
export function ResetPassword({ employee }: { employee: Partial<Employee> }) {
  const [open, setOpen] = useState(false)
  const [pass, setPass] = useState('')
  const [done, setDone] = useState('')
  const { busy, error, run } = useAction()
  const gen = () => setPass(Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000))
  const save = () => run(async () => {
    if (!supabase) throw new Error('В демо-режиме пароли не сбрасываются')
    if (pass.length < 6) throw new Error('Пароль слишком короткий (минимум 6 символов)')
    const { error } = await supabase.rpc('reset_employee_password', { p_employee: employee.id, p_password: pass })
    if (error) throw new Error(error.message)
    setDone(pass); setPass('')
  })
  if (!open) return <button className="ghost small" onClick={() => { setOpen(true); gen() }}>🔑 Сбросить пароль</button>
  return (
    <div className="card stack" style={{ padding: 14, gap: 8 }}>
      {done ? (
        <div className="small">✅ Новый пароль для <b>{employee.nickname}</b>: <code>{done}</code>. Передайте его сотруднику лично (в игре или в ЛС), пусть после входа сменит его кнопкой «🔑 Пароль».</div>
      ) : <>
        <div className="small muted">Если {employee.nickname} забыл пароль, задайте временный и передайте ему лично.</div>
        <div className="row nowrap">
          <input value={pass} onChange={e => setPass(e.target.value)} placeholder="Новый пароль" style={{ maxWidth: 220 }} />
          <button className="ghost small" type="button" onClick={gen} title="Придумать случайный">🎲</button>
          <button className="primary small" disabled={busy} onClick={save}>Задать</button>
          <button className="ghost small" onClick={() => setOpen(false)}>Отмена</button>
        </div>
      </>}
      <ErrorBox error={error} />
    </div>
  )
}

const VK_GROUP = 'https://vk.com/club244041364'

/** Login page: "forgot password" — a code comes as a VK private message from the company community */
export function RecoverPassword({ initialNick, onDone, onCancel }: { initialNick: string; onDone: (nick: string) => void; onCancel: () => void }) {
  const [nick, setNick] = useState(initialNick)
  const [step, setStep] = useState<'nick' | 'code'>('nick')
  const [note, setNote] = useState('')
  const [code, setCode] = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const { busy, error, run, setError } = useAction()

  const send = () => run(async () => {
    if (!supabase) throw new Error('В демо-режиме недоступно')
    if (!nick.trim()) throw new Error('Укажите ник')
    const { data: rid, error } = await supabase.rpc('request_password_code', { p_nick: nick.trim() })
    if (error) throw new Error(error.message)
    setStep('code'); setNote('Отправляем код в ВК…')
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const { data } = await supabase.rpc('password_code_status', { rid })
      const s = data as { pending?: boolean; ok?: boolean; error?: string } | null
      if (!s || s.pending) continue
      if (s.ok) { setNote('✅ Код отправлен вам в личные сообщения ВК от группы GreenDelivery.'); return }
      setStep('nick'); setNote('')
      if (s.error === '901' || s.error === '902') throw new Error('Группа не может написать вам в ЛС. Напишите группе любое сообщение или нажмите «Разрешить сообщения» на её странице, затем запросите код снова.')
      if (s.error === '113' || s.error === '936') throw new Error('ВК в вашей карточке указан неверно. Попросите руководство поправить ссылку или задать вам новый пароль.')
      throw new Error('ВК не принял сообщение (ошибка ' + s.error + '). Попросите руководство задать вам новый пароль.')
    }
    setNote('Код должен прийти в ЛС от группы GreenDelivery в течение минуты.')
  })

  const save = () => run(async () => {
    if (!supabase) throw new Error('В демо-режиме недоступно')
    if (p1.length < 6) throw new Error('Пароль слишком короткий (минимум 6 символов)')
    if (p1 !== p2) throw new Error('Пароли не совпадают')
    const { data, error } = await supabase.rpc('reset_password_with_code', { p_nick: nick.trim(), p_code: code.trim(), p_password: p1 })
    if (error) throw new Error(error.message)
    if (data) throw new Error(String(data))
    onDone(nick.trim())
  })

  return (
    <form className="stack" style={{ textAlign: 'left' }} onSubmit={e => { e.preventDefault(); if (step === 'nick') send(); else save() }}>
      <b>Восстановление пароля</b>
      {step === 'nick' ? <>
        <div className="muted small">Пришлём код в личные сообщения ВК от <a href={VK_GROUP} target="_blank" rel="noreferrer">группы GreenDelivery</a> на страницу, указанную в вашей карточке в штате. Если группа вам ещё не писала, сначала напишите ей любое сообщение.</div>
        <Field label="Игровой ник"><input required autoComplete="username" value={nick} onChange={e => setNick(e.target.value)} placeholder="Ivan_Ivanov" /></Field>
      </> : <>
        <div className="small">{note}</div>
        <Field label="Код из ВК"><input required inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" /></Field>
        <Field label="Новый пароль"><input required type="password" minLength={6} autoComplete="new-password" value={p1} onChange={e => setP1(e.target.value)} /></Field>
        <Field label="Повторите пароль"><input required type="password" minLength={6} autoComplete="new-password" value={p2} onChange={e => setP2(e.target.value)} /></Field>
      </>}
      <ErrorBox error={error} />
      <button className="primary" disabled={busy} style={{ justifyContent: 'center' }}>{step === 'nick' ? 'Получить код' : 'Сменить пароль'}</button>
      <div className="row between">
        <button type="button" className="ghost small" onClick={onCancel}>← Ко входу</button>
        {step === 'code' && <button type="button" className="ghost small" disabled={busy} onClick={() => { setError(''); send() }}>Отправить код ещё раз</button>}
      </div>
      <div className="muted small">Нет доступа к ВК? Напишите директору: он задаст вам новый пароль в разделе «Штат».</div>
    </form>
  )
}
