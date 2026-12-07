import { useState, type ReactNode } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { backend, resetDemo } from './lib/backend'
import { useTable } from './lib/store'
import { Avatar } from './components/ui'
import { Disclaimer, isGuest, setGuest } from './components/Disclaimer'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Staff from './pages/Staff'
import Waybills from './pages/Waybills'
import WaybillEdit from './pages/WaybillEdit'
import Stats from './pages/Stats'
import Finance from './pages/Finance'
import Payroll from './pages/Payroll'
import Prices from './pages/Prices'
import About from './pages/About'
import Settings from './pages/Settings'
import Access from './pages/Access'
import Orders from './pages/Orders'
import Fleet from './pages/Fleet'
import ForStaff from './pages/ForStaff'
import Reviews from './pages/Reviews'
import { ClientOrder, MyOrders } from './pages/ClientOrders'
import type { Perm } from './lib/types'
import { ChangePasswordButton } from './components/Passwords'

type Need = 'public' | 'staff_member' | 'client' | Perm
type NavItem = { to: string; title: string; icon: string; need: Need | Need[]; section?: string }
const STAFF_NAV: NavItem[] = [
  { to: '/', title: 'Главная', icon: '🏠', need: 'staff_member' },
  { to: '/orders', title: 'Заказы клиентов', icon: '📦', need: 'staff_member' },
  { to: '/waybills', title: 'Путевые листы', icon: '🗺️', need: 'staff_member' },
  { to: '/fleet', title: 'Автопарк', icon: '🚛', need: 'staff_member' },
  { to: '/staff', title: 'Сотрудники', icon: '👥', need: 'staff_member' },
  { to: '/stats', title: 'Статистика', icon: '📊', need: 'staff_member' },
  { to: '/payroll', title: 'Зарплаты', icon: '💰', need: 'staff_member' },
  { to: '/finance', title: 'Финансы', icon: '📈', need: 'finance', section: 'Управление' },
  { to: '/access', title: 'Права доступа', icon: '🛡️', need: 'roles' },
  { to: '/settings', title: 'Настройки', icon: '⚙️', need: 'settings' },
  { to: '/for-staff', title: 'Сотрудникам', icon: '📋', need: 'staff_member', section: 'Компания' },
  { to: '/about', title: 'О компании', icon: 'ℹ️', need: 'public' },
  { to: '/prices', title: 'Цены', icon: '🏷️', need: 'public' },
  { to: '/reviews', title: 'Отзывы', icon: '⭐', need: 'public' },
]
const CLIENT_NAV: NavItem[] = [
  { to: '/order', title: 'Оформить заказ', icon: '📝', need: 'client' },
  { to: '/my-orders', title: 'Мои заказы', icon: '📦', need: 'client' },
  { to: '/prices', title: 'Цены', icon: '🏷️', need: 'public' },
  { to: '/reviews', title: 'Отзывы', icon: '⭐', need: 'public' },
  { to: '/about', title: 'О компании и связь', icon: 'ℹ️', need: 'public' },
]

function useAllowed() {
  const auth = useAuth()
  return (need: Need | Need[]) => (Array.isArray(need) ? need : [need]).some(n =>
    n === 'public' || (n === 'staff_member' ? auth.isStaff : n === 'client' ? !!auth.client : auth.can(n)))
}

function Guard({ need, children }: { need: Need | Need[]; children: ReactNode }) {
  const allowed = useAllowed()
  const { client } = useAuth()
  if (allowed(need)) return <>{children}</>
  return <Navigate to={client ? '/order' : '/'} replace />
}

function Shell() {
  const auth = useAuth()
  const allowed = useAllowed()
  const { rows: company } = useTable('company_info')
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const isPublic = ['/about', '/prices', '/reviews'].includes(loc.pathname)

  if (!auth.ready) return <div className="center-page muted">Загрузка…</div>
  const guest = !auth.isStaff && !auth.client && isGuest()
  if (!auth.isStaff && !auth.client && !isPublic) return guest ? <Navigate to="/about" replace /> : <Login />
  if (auth.client && loc.pathname === '/') return <Navigate to="/order" replace />

  const name = company[0]?.name ?? 'GreenDelivery'
  const visible = (auth.client ? CLIENT_NAV : STAFF_NAV).filter(n => allowed(n.need))

  return (
    <div className="app">
      <div className="mobile-top">
        <div className="brand" style={{ padding: 0 }}><span className="logo">G</span>{name}</div>
        <button onClick={() => setOpen(!open)}>☰</button>
      </div>
      <aside className={'side' + (open ? ' open' : '')} onClick={() => setOpen(false)}>
        <div className="brand"><span className="logo">G</span><div>{name}<small>Транспортная компания</small></div></div>
        <nav className="nav stack" style={{ gap: 2 }}>
          {visible.map(n => (
            <div key={n.to}>
              {n.section && <div className="sep">{n.section}</div>}
              <NavLink to={n.to} end={n.to === '/'}><span className="ico">{n.icon}</span>{n.title}</NavLink>
            </div>
          ))}
        </nav>
        <div className="who">
          {auth.client ? (
            <div className="stack" style={{ gap: 6 }}>
              <div className="row nowrap"><Avatar e={auth.client} /><div><b>{auth.client.nickname}</b><div className="muted small">Клиент</div></div></div>
              <div className="row"><button className="ghost small" onClick={auth.logout}>Выйти</button></div>
            </div>
          ) : auth.me && auth.isStaff ? (
            <div className="stack" style={{ gap: 6 }}>
              <div className="row"><Avatar e={auth.me} /><div><b>{auth.me.nickname}</b><div className="muted small">{auth.position?.name ?? 'Сотрудник'}{auth.me.is_admin ? ' · админ' : ''}</div></div></div>
              <div className="row">
                <button className="ghost small" onClick={auth.logout}>Выйти</button>
                {backend.mode === 'supabase' && <ChangePasswordButton />}
                {backend.mode === 'demo' && <button className="ghost small" onClick={resetDemo} title="Вернуть демо-данные к исходным">Сбросить демо</button>}
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {guest && <div className="row nowrap"><span className="avatar">👀</span><div><b>Гость</b><div className="muted small">Просмотр без входа</div></div></div>}
              <div className="row"><button className="primary small" onClick={() => { setGuest(false); location.hash = '#/' }}>Войти</button></div>
            </div>
          )}
          {backend.mode === 'demo' && <div className="muted small" style={{ marginTop: 8 }}>Демо-режим: данные хранятся только в этом браузере.</div>}
        </div>
      </aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Guard need="staff_member"><Dashboard /></Guard>} />
          <Route path="/orders" element={<Guard need="staff_member"><Orders /></Guard>} />
          <Route path="/waybills" element={<Guard need="staff_member"><Waybills /></Guard>} />
          <Route path="/waybills/:id" element={<Guard need="staff_member"><WaybillEdit /></Guard>} />
          <Route path="/fleet" element={<Guard need="staff_member"><Fleet /></Guard>} />
          <Route path="/staff" element={<Guard need="staff_member"><Staff /></Guard>} />
          <Route path="/stats" element={<Guard need="staff_member"><Stats /></Guard>} />
          <Route path="/payroll" element={<Guard need="staff_member"><Payroll /></Guard>} />
          <Route path="/finance" element={<Guard need="finance"><Finance /></Guard>} />
          <Route path="/access" element={<Guard need="roles"><Access /></Guard>} />
          <Route path="/settings" element={<Guard need="settings"><Settings /></Guard>} />
          <Route path="/order" element={<Guard need="client"><ClientOrder /></Guard>} />
          <Route path="/my-orders" element={<Guard need="client"><MyOrders /></Guard>} />
          <Route path="/for-staff" element={<Guard need="staff_member"><ForStaff /></Guard>} />
          <Route path="/about" element={<About />} />
          <Route path="/prices" element={<Prices />} />
          <Route path="/reviews" element={<Reviews />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Disclaimer />
      </main>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </HashRouter>
  )
}
