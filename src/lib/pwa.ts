// "Install as an app" on phones and computers (Chrome/Edge/Samsung give a prompt; iPhone needs Safari's Share menu).
interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallPrompt | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as InstallPrompt; emit() })
  window.addEventListener('appinstalled', () => { deferred = null; emit() })
}

export const pwa = {
  canPrompt: () => !!deferred,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
  async install() {
    if (!deferred) return false
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    deferred = null; emit()
    return outcome === 'accepted'
  },
  installed: () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true || '__TAURI_INTERNALS__' in window,
  isIos: () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  isMobile: () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent),
}
