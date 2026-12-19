// Card on "Сотрудникам": add the site to the phone's home screen like an app.
import { useState, useSyncExternalStore } from 'react'
import { pwa } from '../lib/pwa'

export function InstallApp() {
  const canPrompt = useSyncExternalStore(pwa.subscribe, pwa.canPrompt)
  const [done, setDone] = useState(false)
  if (pwa.installed()) return null
  const ios = pwa.isIos()
  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>📱 Приложение на телефон</h2>
      <div className="muted">Значок GreenDelivery на рабочем столе телефона: кабинет открывается в отдельном окне, как обычное приложение. Скачивать ничего не нужно.</div>
      {done ? <div className="note small">✅ Готово, значок появится на рабочем столе</div>
        : canPrompt ? <div><button className="primary" onClick={async () => setDone(await pwa.install())}>📲 Установить</button></div>
        : ios ? (
          <ol className="small install-steps">
            <li>Откройте сайт в <b>Safari</b></li>
            <li>Нажмите «Поделиться» <span className="muted">(квадрат со стрелкой вверх)</span></li>
            <li>Выберите «На экран „Домой“» и нажмите «Добавить»</li>
          </ol>
        ) : (
          <ol className="small install-steps">
            <li>Откройте сайт на телефоне в <b>Chrome</b> (или Яндекс Браузере, Samsung Internet)</li>
            <li>Нажмите меню <b>⋮</b></li>
            <li>Выберите «Установить приложение» или «Добавить на главный экран»</li>
          </ol>
        )}
    </div>
  )
}
