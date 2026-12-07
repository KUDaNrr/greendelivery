import { useState, type ReactNode } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { backend, resetDemo } from './lib/backend'
import { accessTitle } from './lib/calc'
import { useTable } from './lib/store'
import { Avatar } from './components/ui'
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

type Need = 'public' | 'employee' | 'manager' | 'leader'
const NAV: { to: string; title: string; icon: string; need: Need; section?: string }[] = [
  { to: '/', title: 'Главная', icon: '🏠', need: 'employee' },
  { to: '/waybills', title: 'Путевые листы', icon: '🗺️', need: 'employee' },
  { to: '/staff', title: 'Сотрудники', icon: '👥', need: 'employee' },
  { to: '/stats', title: 'Статистика', icon: '📊', need: 'employee' },
  { to: '/payroll', title: 'Зарплаты', icon: '💰', need: 'employee' },
  { to: '/finance', title: 'Финансы', icon: '📈', need: 'manager', section: 'Управление' },
  { to: '/settings', title: 'Настройки', icon: '⚙️', need: 'leader' },
  { to: '/about', title: 'О компании', icon: 'ℹ️', need: 'public', section: 'Компания' },
  { to: '/prices', title: 'Цены', icon: '🏷️', need: 'public' },
]

function Guard({ need, children }: { need: Need; children: ReactNode }) {
  const { can } = useAuth()
  if (need === 'public' || can(need)) return <>{children}</>
  return <Navigate to="/" replace />
}

function Shell() {
  const auth = useAuth()
  const { rows: company } = useTable('company_info')
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const isPublic = ['/about', '/prices'].includes(loc.pathname)

  if (!auth.ready) return <div className="center-page muted">Загрузка…</div>
  if (auth.access === 'none' && !isPublic) return <Login />

  const name = company[0]?.name ?? 'GreenDelivery'
  const visible = NAV.filter(n => n.need === 'public' || auth.can(n.need))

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
          {auth.me && auth.access !== 'none' ? (
            <div className="stack" style={{ gap: 6 }}>
              <div className="row"><Avatar e={auth.me} /><div><b>{auth.me.nickname}</b><div className="muted small">{auth.position?.name ?? accessTitle.employee}</div></div></div>
              <div className="row">
                <button className="ghost small" onClick={auth.logout}>Выйти</button>
                {backend.mode === 'demo' && <button className="ghost small" onClick={resetDemo} title="Вернуть демо-данные к исходным">Сбросить демо</button>}
              </div>
            </div>
          ) : (
            <NavLink to="/">Войти</NavLink>
          )}
          {backend.mode === 'demo' && <div className="muted small" style={{ marginTop: 8 }}>Демо-режим: данные хранятся только в этом браузере.</div>}
        </div>
      </aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Guard need="employee"><Dashboard /></Guard>} />
          <Route path="/waybills" element={<Guard need="employee"><Waybills /></Guard>} />
          <Route path="/waybills/:id" element={<Guard need="employee"><WaybillEdit /></Guard>} />
          <Route path="/staff" element={<Guard need="employee"><Staff /></Guard>} />
          <Route path="/stats" element={<Guard need="employee"><Stats /></Guard>} />
          <Route path="/payroll" element={<Guard need="employee"><Payroll /></Guard>} />
          <Route path="/finance" element={<Guard need="manager"><Finance /></Guard>} />
          <Route path="/settings" element={<Guard need="leader"><Settings /></Guard>} />
          <Route path="/about" element={<About />} />
          <Route path="/prices" element={<Prices />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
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
