import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { backend } from '../lib/backend'
import { useTable } from '../lib/store'
import { ErrorBox, Field, useAction } from '../components/ui'
import { Disclaimer, setGuest } from '../components/Disclaimer'
import { RecoverPassword } from '../components/Passwords'

export default function Login() {
  const auth = useAuth()
  const { rows: company } = useTable('company_info')
  const name = company[0]?.name ?? 'GreenDelivery'
  const [who, setWho] = useState<'staff' | 'client'>(auth.isAnonSession ? 'client' : 'staff')
  const nav = useNavigate()

  return (
    <div className="center-page">
      <div className="card login stack" style={{ gap: 14, padding: 28 }}>
        <div className="brand" style={{ flexDirection: 'column', padding: 0 }}>
          <span className="logo">G</span>
          <div style={{ fontSize: 22 }}>{name}</div>
          <div className="muted small" style={{ fontWeight: 400 }}>Транспортная компания · {who === 'staff' ? 'вход для сотрудников' : 'заказ перевозки'}</div>
        </div>
        <div className="who-switch">
          <button type="button" className={who === 'client' ? 'on' : ''} onClick={() => setWho('client')}><span>📦</span>Я клиент<small>Заказать перевозку</small></button>
          <button type="button" className={who === 'staff' ? 'on' : ''} onClick={() => setWho('staff')}><span>👷</span>Я сотрудник<small>Вход в рабочий кабинет</small></button>
        </div>
        {who === 'client' ? <ClientLogin />
          : backend.mode === 'demo' ? <DemoLogin />
          : !auth.signedIn || auth.isAnonSession ? <VkLogin /> : !auth.me ? <Register /> : <Pending />}
        <ErrorBox error={auth.error} />
        <button type="button" className="ghost guest-btn" onClick={() => { setGuest(true); nav('/about') }}>👀 Продолжить как гость</button>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link to="/about">О компании</Link>·<Link to="/prices">Цены на услуги</Link>·<Link to="/reviews">Отзывы</Link>
        </div>
        <Disclaimer compact />
      </div>
    </div>
  )
}

function VkLogin() {
  const { loginVk, loginPassword, signUp, vkEnabled } = useAuth()
  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>('login')
  const [recovered, setRecovered] = useState(false)
  const [nick, setNick] = useState('')
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [fio, setFio] = useState('')
  const [vk, setVk] = useState('')
  const { busy, error, run, setError } = useAction()

  if (mode === 'recover') return <RecoverPassword initialNick={nick} onCancel={() => setMode('login')} onDone={n => { setNick(n); setPass(''); setRecovered(true); setMode('login') }} />

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'login') return run(() => loginPassword(nick, pass))
    if (pass !== pass2) return setError('Пароли не совпадают')
    run(() => signUp(nick, pass, fio, vk))
  }

  return (
    <form className="stack" style={{ textAlign: 'left' }} onSubmit={submit}>
      <div className="tabs" style={{ marginBottom: 4 }}>
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError('') }}>Вход</button>
        <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setError('') }}>Регистрация</button>
      </div>
      <Field label="Игровой ник (Имя_Фамилия)">
        <input required autoComplete="username" value={nick} onChange={e => setNick(e.target.value)} placeholder="Ivan_Ivanov" />
      </Field>
      <Field label="Пароль">
        <input required type="password" minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pass} onChange={e => setPass(e.target.value)} />
      </Field>
      {mode === 'signup' && <>
        <Field label="Повторите пароль"><input required type="password" minLength={6} autoComplete="new-password" value={pass2} onChange={e => setPass2(e.target.value)} /></Field>
        <Field label="ФИО персонажа"><input value={fio} onChange={e => setFio(e.target.value)} placeholder="Иванов Иван Иванович" /></Field>
        <Field label="Ссылка на ВК (необязательно)"><input value={vk} onChange={e => setVk(e.target.value)} placeholder="https://vk.com/..." /></Field>
        <div className="muted small">Не используйте пароль от игры. Если ваш ник уже есть в штате, руководство подтвердит, что это вы.</div>
      </>}
      {mode === 'login' && recovered && <div className="small">✅ Пароль изменён, войдите с новым.</div>}
      {mode === 'login' && <button type="button" className="ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => { setError(''); setMode('recover') }}>Забыли пароль?</button>}
      <ErrorBox error={error} />
      <button className="primary" disabled={busy} style={{ justifyContent: 'center' }}>{mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
      {vkEnabled && <button type="button" className="vk" style={{ justifyContent: 'center' }} onClick={loginVk}>Войти через ВКонтакте</button>}
    </form>
  )
}

function Register() {
  const { register, vkName, logout, metaNickname } = useAuth()
  const [nick, setNick] = useState(metaNickname)
  const [fio, setFio] = useState('')
  const [vk, setVk] = useState('')
  const { busy, error, run } = useAction()
  return (
    <form className="stack" style={{ textAlign: 'left' }} onSubmit={e => { e.preventDefault(); run(() => register(nick, fio, vk)) }}>
      <div className="muted">Привет{vkName ? `, ${vkName}` : ''}! Укажите данные персонажа.</div>
      <Field label="Игровой ник (Имя_Фамилия)"><input required pattern="[A-Za-z]+_[A-Za-z]+" value={nick} onChange={e => setNick(e.target.value)} placeholder="Ivan_Ivanov" /></Field>
      <Field label="ФИО персонажа"><input value={fio} onChange={e => setFio(e.target.value)} placeholder="Иванов Иван Иванович" /></Field>
      <Field label="Ссылка на ВК (необязательно)"><input value={vk} onChange={e => setVk(e.target.value)} placeholder="https://vk.com/..." /></Field>
      <ErrorBox error={error} />
      <button className="primary" disabled={busy}>Отправить заявку</button>
      <button type="button" className="ghost" onClick={logout}>Выйти</button>
    </form>
  )
}

function Pending() {
  const { me, logout } = useAuth()
  return (
    <>
      <div className="note">
        {me?.status === 'fired'
          ? 'Вы уволены из компании. Доступ закрыт.'
          : <>Заявка <b>{me?.nickname}</b> отправлена. Дождитесь, пока руководство её подтвердит. Страница обновится сама.</>}
      </div>
      <button className="ghost" onClick={logout}>Выйти</button>
    </>
  )
}

function DemoLogin() {
  const { loginDemo } = useAuth()
  const { rows: employees } = useTable('employees')
  const { rows: positions } = useTable('positions')
  const [id, setId] = useState('')
  const sorted = [...employees].filter(e => e.status === 'active').sort((a, b) =>
    (positions.find(p => p.id === a.position_id)?.sort ?? 99) - (positions.find(p => p.id === b.position_id)?.sort ?? 99))
  return (
    <div className="stack" style={{ textAlign: 'left' }}>
      <div className="note small">Демо-режим: сервер ещё не подключён. Выберите, под кем войти, чтобы посмотреть приложение глазами разных должностей.</div>
      <select value={id} onChange={e => setId(e.target.value)}>
        <option value="">Выберите сотрудника…</option>
        {sorted.map(e => <option key={e.id} value={e.id}>{e.nickname} · {positions.find(p => p.id === e.position_id)?.name}</option>)}
      </select>
      <button className="primary" disabled={!id} onClick={() => loginDemo(id)}>Войти</button>
    </div>
  )
}

function ClientLogin() {
  const { loginClient } = useAuth()
  const [nick, setNick] = useState('')
  const [fio, setFio] = useState('')
  const [vk, setVk] = useState('')
  const { busy, error, run } = useAction()
  return (
    <form className="stack" style={{ textAlign: 'left' }} onSubmit={e => { e.preventDefault(); run(() => loginClient(nick, fio, vk)) }}>
      <div className="muted small">Регистрация не нужна. Оставьте данные для связи, и сможете оформить заказ и следить за его статусом.</div>
      <Field label="Игровой ник"><input required value={nick} onChange={e => setNick(e.target.value)} placeholder="Ivan_Ivanov" /></Field>
      <Field label="ФИО персонажа"><input value={fio} onChange={e => setFio(e.target.value)} placeholder="Иванов Иван Иванович" /></Field>
      <Field label="ВК для связи"><input required value={vk} onChange={e => setVk(e.target.value)} placeholder="https://vk.com/..." /></Field>
      <ErrorBox error={error} />
      <button className="primary big" disabled={busy} style={{ justifyContent: 'center' }}>Продолжить к заказу →</button>
    </form>
  )
}
