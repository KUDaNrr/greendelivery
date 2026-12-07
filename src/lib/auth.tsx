import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { backend, supabase } from './backend'
import { db, reloadAll, useTable } from './store'
import type { Access, Client, Employee, Perm, Position } from './types'

const VK_CLIENT_ID = import.meta.env.VITE_VK_CLIENT_ID as string | undefined
const DEMO_KEY = 'gd-demo-user'
const DEMO_CLIENT_KEY = 'gd-demo-client'

interface AuthState {
  ready: boolean
  /** Signed in to the backend (VK or demo) */
  signedIn: boolean
  /** Employee row of the signed-in user, if any (may be pending) */
  me: Employee | null
  position: Position | null
  access: Access
  /** Active, approved employee */
  isStaff: boolean
  /** Has a permission (admins have all) */
  can: (perm: Perm) => boolean
  /** Client (customer) session, if signed in as a client */
  client: Client | null
  isAnonSession: boolean
  loginClient: (nickname: string, fullName: string, vkUrl: string) => Promise<void>
  vkName: string
  vkEnabled: boolean
  loginVk: () => Promise<void>
  loginPassword: (nickname: string, password: string) => Promise<void>
  signUp: (nickname: string, password: string, fullName: string, vkUrl: string) => Promise<void>
  metaNickname: string
  loginDemo: (employeeId: string) => void
  register: (nickname: string, fullName: string, vkUrl: string) => Promise<void>
  logout: () => Promise<void>
  error: string
}

const Ctx = createContext<AuthState | null>(null)
export const useAuth = () => useContext(Ctx)!


// ── PKCE helpers for VK ID OAuth 2.1 ──
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const randomString = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)))
const redirectUri = () => location.origin + location.pathname

/** Accounts are keyed by game nickname; Supabase needs an email, so we derive a technical one. */
export const nickToEmail = (nick: string) => `${nick.trim().toLowerCase()}@greendelivery.local`
export const NICK_RE = /^[A-Za-z]+_[A-Za-z]+$/

const authError = (m: string) =>
  /invalid login credentials/i.test(m) ? 'Неверный ник или пароль'
  : /already registered|already exists/i.test(m) ? 'Аккаунт с таким ником уже зарегистрирован'
  : /password should be at least/i.test(m) ? 'Пароль слишком короткий (минимум 6 символов)'
  : /email not confirmed/i.test(m) ? 'Аккаунт не подтверждён: в Supabase нужно выключить подтверждение почты'
  : m

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [demoId, setDemoId] = useState<string | null>(() => localStorage.getItem(DEMO_KEY))
  const [demoClientId, setDemoClientId] = useState<string | null>(() => localStorage.getItem(DEMO_CLIENT_KEY))
  const { rows: clients } = useTable('clients')
  const [error, setError] = useState('')
  const { rows: employees, loaded } = useTable('employees')
  const { rows: positions } = useTable('positions')

  // Supabase session + VK callback
  useEffect(() => {
    if (!supabase) { setReady(true); return }
    const sb = supabase
    sb.auth.getSession().then(({ data }) => { setSession(data.session); })
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { setSession(s); reloadAll() })

    const q = new URLSearchParams(location.search)
    const code = q.get('code'), state = q.get('state'), deviceId = q.get('device_id')
    if (code && state) {
      history.replaceState(null, '', location.pathname + location.hash)
      const saved = JSON.parse(sessionStorage.getItem('gd-vk') || '{}')
      if (saved.state !== state) { setError('Ошибка входа через ВК: неверный state'); setReady(true); return }
      sb.functions.invoke('vk-auth', {
        body: { code, device_id: deviceId, code_verifier: saved.verifier, redirect_uri: redirectUri(), state },
      }).then(async ({ data, error }) => {
        if (error || !data?.token_hash) throw new Error(error?.message || data?.error || 'нет ответа')
        const { error: e2 } = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' })
        if (e2) throw e2
      }).catch(e => setError('Ошибка входа через ВК: ' + e.message)).finally(() => setReady(true))
    } else {
      setReady(true)
    }
    return () => sub.subscription.unsubscribe()
  }, [])

  const me = useMemo(() => {
    if (backend.mode === 'demo') return employees.find(e => e.id === demoId) ?? null
    if (!session) return null
    return employees.find(e => e.user_id === session.user.id) ?? null
  }, [employees, session, demoId])

  const position = positions.find(p => p.id === me?.position_id) ?? null
  const access: Access =
    me && me.status === 'active' && (backend.mode === 'demo' || me.link_status === 'linked')
      ? position?.access ?? 'employee'
      : 'none'

  const loginVk = useCallback(async () => {
    if (!VK_CLIENT_ID) { setError('Вход через ВК ещё не настроен (нет VITE_VK_CLIENT_ID)'); return }
    const verifier = randomString(48)
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const state = randomString(16)
    sessionStorage.setItem('gd-vk', JSON.stringify({ verifier, state }))
    const u = new URL('https://id.vk.com/authorize')
    u.search = new URLSearchParams({
      response_type: 'code', client_id: VK_CLIENT_ID, redirect_uri: redirectUri(), state,
      code_challenge: challenge, code_challenge_method: 'S256', scope: 'vkid.personal_info',
    }).toString()
    location.href = u.toString()
  }, [])

  const loginPassword = useCallback(async (nickname: string, password: string) => {
    if (!supabase) return
    const { error } = await supabase.auth.signInWithPassword({ email: nickToEmail(nickname), password })
    if (error) throw new Error(authError(error.message))
  }, [])

  const signUp = useCallback(async (nickname: string, password: string, fullName: string, vkUrl: string) => {
    if (!supabase) return
    if (!NICK_RE.test(nickname.trim())) throw new Error('Ник должен быть в формате Имя_Фамилия латиницей')
    const { data, error } = await supabase.auth.signUp({
      email: nickToEmail(nickname), password,
      options: { data: { nickname: nickname.trim(), full_name: fullName, vk_url: vkUrl } },
    })
    if (error) throw new Error(authError(error.message))
    if (!data.session) throw new Error('Регистрация прошла, но вход не выполнен: в Supabase нужно выключить подтверждение почты')
    const { error: e2 } = await supabase.rpc('register_self', { p_nickname: nickname.trim(), p_full_name: fullName, p_vk_url: vkUrl })
    if (e2) throw new Error(e2.message)
    reloadAll()
  }, [])

  const isAnonSession = backend.mode === 'demo' ? !!demoClientId : !!session?.user.is_anonymous
  const client = backend.mode === 'demo'
    ? clients.find(c => c.id === demoClientId) ?? null
    : session ? clients.find(c => c.user_id === session.user.id) ?? null : null

  const loginClient = useCallback(async (nickname: string, fullName: string, vkUrl: string) => {
    if (!nickname.trim()) throw new Error('Укажите ник')
    if (backend.mode === 'demo') {
      const c = db.peek('clients').find(x => x.nickname.toLowerCase() === nickname.trim().toLowerCase())
        ?? await db.insert('clients', { user_id: crypto.randomUUID(), nickname: nickname.trim(), full_name: fullName, vk_url: vkUrl })
      localStorage.removeItem(DEMO_KEY); setDemoId(null)
      localStorage.setItem(DEMO_CLIENT_KEY, c.id); setDemoClientId(c.id)
      return
    }
    const sb = supabase!
    let { data } = await sb.auth.getSession()
    if (!data.session?.user.is_anonymous) {
      if (data.session) await sb.auth.signOut()
      const r = await sb.auth.signInAnonymously()
      if (r.error) throw new Error(r.error.message)
      data = { session: r.data.session }
    }
    const uid = data.session!.user.id
    const existing = (await sb.from('clients').select('id').eq('user_id', uid).maybeSingle()).data
    const row = { nickname: nickname.trim(), full_name: fullName, vk_url: vkUrl }
    const res = existing
      ? await sb.from('clients').update(row).eq('id', existing.id)
      : await sb.from('clients').insert({ ...row, user_id: uid })
    if (res.error) throw new Error(res.error.message)
    reloadAll()
  }, [])

  const loginDemo = useCallback((id: string) => {
    localStorage.removeItem(DEMO_CLIENT_KEY); setDemoClientId(null)
    localStorage.setItem(DEMO_KEY, id); setDemoId(id)
  }, [])

  const register = useCallback(async (nickname: string, fullName: string, vkUrl: string) => {
    if (!supabase) return
    const { error } = await supabase.rpc('register_self', { p_nickname: nickname, p_full_name: fullName, p_vk_url: vkUrl })
    if (error) throw new Error(error.message)
    reloadAll()
  }, [])

  const logout = useCallback(async () => {
    if (supabase) await supabase.auth.signOut()
    localStorage.removeItem(DEMO_KEY); setDemoId(null)
    localStorage.removeItem(DEMO_CLIENT_KEY); setDemoClientId(null)
    localStorage.removeItem('gd-guest')
  }, [])

  const meta = session?.user.user_metadata ?? {}
  const value: AuthState = {
    ready: ready && (backend.mode === 'demo' || !session || loaded),
    signedIn: backend.mode === 'demo' ? !!me || !!client : !!session,
    me, position, access,
    isStaff: access !== 'none',
    can: perm => access !== 'none' && (!!me?.is_admin || (position?.permissions ?? []).includes(perm)),
    client, isAnonSession, loginClient,
    vkName: [meta.first_name, meta.last_name].filter(Boolean).join(' '),
    vkEnabled: !!VK_CLIENT_ID, loginVk, loginPassword, signUp, metaNickname: String(meta.nickname ?? ''),
    loginDemo, register, logout, error,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
