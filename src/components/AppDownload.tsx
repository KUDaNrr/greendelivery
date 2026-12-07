// Desktop app download: reads the latest published GitHub release and offers the installer for the visitor's OS.
import { useEffect, useState } from 'react'
import { Modal } from './ui'

const REPO = 'KUDaNrr/greendelivery'
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`

interface Asset { name: string; url: string; size: number }
interface Release { version: string; assets: Asset[] }
type Os = 'windows' | 'mac' | 'linux'

const KINDS: { os: Os; test: RegExp; title: string; icon: string; hint: string }[] = [
  { os: 'windows', test: /x64-setup\.exe$/i, title: 'Windows', icon: '🪟', hint: 'Установщик .exe (Windows 10/11)' },
  { os: 'windows', test: /\.msi$/i, title: 'Windows (MSI)', icon: '🪟', hint: 'Для установки администратором' },
  { os: 'mac', test: /\.dmg$/i, title: 'macOS', icon: '🍎', hint: 'Intel и Apple Silicon' },
  { os: 'linux', test: /\.AppImage$/i, title: 'Linux AppImage', icon: '🐧', hint: 'Запускается без установки' },
  { os: 'linux', test: /\.deb$/i, title: 'Linux .deb', icon: '🐧', hint: 'Ubuntu, Debian, Mint' },
]

// Last known release, used when GitHub's API is unavailable (it allows only 60 requests an hour per visitor).
// Newer releases are picked up from the API automatically; this only needs updating occasionally.
const FALLBACK_TAG = 'desktop-v0.1.1'
const FALLBACK: Release = {
  version: FALLBACK_TAG.replace(/^desktop-/, ''),
  assets: [
    ['GreenDelivery_0.1.1_x64-setup.exe', 2172670], ['GreenDelivery_0.1.1_x64_en-US.msi', 3186688],
    ['GreenDelivery_0.1.1_universal.dmg', 6278353], ['GreenDelivery_0.1.1_amd64.AppImage', 81660408],
    ['GreenDelivery_0.1.1_amd64.deb', 3348772],
  ].map(([name, size]) => ({ name: String(name), size: Number(size), url: `https://github.com/${REPO}/releases/download/${FALLBACK_TAG}/${name}` })),
}
const CACHE_KEY = 'gd-app-release'

let cache: Promise<Release | null> | null = null
function loadRelease(): Promise<Release | null> {
  let saved: { at: number; rel: Release } | null = null
  try { saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') } catch { saved = null }
  if (saved && Date.now() - saved.at < 3600_000) return Promise.resolve(saved.rel)
  // Newest published release with files; pre-releases count too (releases/latest skips them)
  cache ??= fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`)
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
    .then((list: { draft: boolean; tag_name: string; assets: { name: string; browser_download_url: string; size: number }[] }[]) => {
      const j = list.find(r => !r.draft && r.assets?.length)
      if (!j) return saved?.rel ?? FALLBACK
      const rel = {
        version: String(j.tag_name ?? '').replace(/^desktop-/, ''),
        assets: j.assets.map(a => ({ name: a.name, url: a.browser_download_url, size: a.size })),
      }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), rel })) } catch { /* private mode */ }
      return rel
    })
    .catch(() => saved?.rel ?? FALLBACK)
  return cache
}

function detectOs(): Os {
  const ua = navigator.userAgent
  if (/Mac/i.test(ua)) return 'mac'
  if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return 'linux'
  return 'windows'
}

export const inDesktopApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export function AppDownload({ compact }: { compact?: boolean }) {
  const [rel, setRel] = useState<Release | null | undefined>(undefined)
  useEffect(() => { loadRelease().then(setRel) }, [])
  const os = detectOs()

  if (inDesktopApp()) return <div className="note">✅ Вы уже в приложении GreenDelivery.</div>
  if (rel === undefined) return <div className="muted">Ищу последнюю версию…</div>

  const files = KINDS.flatMap(k => {
    const a = rel?.assets.find(x => k.test.test(x.name))
    return a ? [{ ...k, ...a }] : []
  })
  if (!rel || files.length === 0) {
    return (
      <div className="stack">
        <div className="muted">Приложение готовится к выпуску. Загляните чуть позже.</div>
        <div><a className="btn" href={`https://github.com/${REPO}/releases`} target="_blank" rel="noreferrer">Все версии на GitHub</a></div>
      </div>
    )
  }
  const main = files.find(f => f.os === os) ?? files[0]
  const others = files.filter(f => f !== main)
  const mb = (n: number) => `${(n / 1048576).toFixed(0)} МБ`

  return (
    <div className="stack">
      <a className="btn primary big app-dl" href={main.url}>
        <span style={{ fontSize: 22 }}>{main.icon}</span>
        <span className="stack" style={{ gap: 0, alignItems: 'flex-start' }}>
          <b>Скачать для {main.title}</b>
          <small>версия {rel.version} · {mb(main.size)}</small>
        </span>
      </a>
      {!compact && <div className="muted small">{main.hint}</div>}
      <div className="row">
        {others.map(f => <a key={f.name} className="btn small" href={f.url} title={f.hint}>{f.icon} {f.title}</a>)}
      </div>
      {!compact && (
        <div className="muted small">
          Приложение открывает тот же сайт в отдельном окне: данные общие и обновляются сразу. Windows может показать
          предупреждение SmartScreen, нажмите «Подробнее» → «Выполнить в любом случае».
        </div>
      )}
    </div>
  )
}

export function AppDownloadButton() {
  const [open, setOpen] = useState(false)
  if (inDesktopApp()) return null
  return (
    <>
      <button className="primary" onClick={() => setOpen(true)}>💻 Наше приложение</button>
      {open && (
        <Modal title="💻 Приложение GreenDelivery" onClose={() => setOpen(false)}>
          <div className="stack">
            <div className="muted">Всё то же, что на сайте, но в отдельном окне на компьютере: заказы, путевые листы и кабинет всегда под рукой.</div>
            <AppDownload />
          </div>
        </Modal>
      )}
    </>
  )
}
