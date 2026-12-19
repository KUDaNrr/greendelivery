// Personal signature (drawn or uploaded) and the company seal, used on waybills.
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { supabase } from '../lib/backend'
import type { Waybill } from '../lib/types'
import { ErrorBox, Modal, useAction } from './ui'

/** Signatures by employee id, and the company seal */
export function useSignatures() {
  const { rows } = useTable('signatures')
  const { rows: company } = useTable('company_info')
  const map = new Map(rows.map(r => [r.employee_id, r.image]))
  const seal = company[0]?.settings?.seal as string | undefined
  return { of: (id: string | null | undefined) => (id ? map.get(id) : undefined), seal: seal || undefined, rows }
}

/** Driver signs a waybill: server checks he is in the crew and has a signature */
export async function signWaybill(w: Pick<Waybill, 'id' | 'driver_signs'>, meId: string) {
  if (supabase) {
    const { error } = await supabase.rpc('sign_waybill', { wid: w.id })
    if (error) throw new Error(error.message)
    await db.reload('waybills')
    return
  }
  if (!db.peek('signatures').some(s => s.employee_id === meId)) throw new Error('Сначала загрузите свою подпись на странице «Сотрудникам»')
  const list = w.driver_signs ?? []
  if (!list.some(s => s.id === meId)) await db.update('waybills', w.id, { driver_signs: [...list, { id: meId, at: new Date().toISOString() }] })
}

/** Reads an image file, scales it down to fit max×max and returns a PNG data URL */
function fileToDataUrl(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Нужна картинка (PNG или JPG)'))
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, maxW / img.width, maxH / img.height)
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('Не удалось открыть картинку'))
    img.src = URL.createObjectURL(file)
  })
}

export function SignatureCard() {
  const { me, can } = useAuth()
  const sig = useSignatures()
  const { rows } = useTable('signatures')
  const { rows: company } = useTable('company_info')
  const [drawing, setDrawing] = useState(false)
  const { busy, error, run } = useAction()
  if (!me) return null
  const mine = rows.find(r => r.employee_id === me.id)

  const saveSig = (image: string) => run(async () => {
    if (image.length > 380000) throw new Error('Картинка слишком большая, возьмите поменьше')
    if (mine) await db.update('signatures', mine.id, { image, updated_at: new Date().toISOString() })
    else await db.insert('signatures', { employee_id: me.id, image, updated_at: new Date().toISOString() })
  })
  const saveSeal = (seal: string | null) => run(async () => {
    if (seal && seal.length > 380000) throw new Error('Картинка слишком большая, возьмите поменьше')
    await db.update('company_info', 1, { settings: { ...(company[0]?.settings ?? {}), seal: seal ?? '' } })
  })
  const upload = (onPick: (f: File) => void) => {
    const inp = document.createElement('input')
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'
    inp.onchange = () => { const f = inp.files?.[0]; if (f) onPick(f) }
    inp.click()
  }

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>✍️ Моя подпись</h2>
      <div className="muted">Ставится в путевых листах: водитель подписывает рейс, руководитель подписывает при подтверждении.</div>
      <div className="sig-box">{mine ? <img src={mine.image} alt="Подпись" /> : <span className="muted small">Подписи пока нет</span>}</div>
      <div className="row">
        <button className="primary" onClick={() => setDrawing(true)}>Нарисовать</button>
        <button onClick={() => upload(f => run(async () => saveSig(await fileToDataUrl(f, 600, 240))))}>Загрузить картинку</button>
        {mine && <button className="ghost" disabled={busy} onClick={() => run(() => db.remove('signatures', mine.id))}>Удалить</button>}
      </div>
      {can('company') && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <b>🔵 Печать компании</b>
          <div className="muted small">Ставится рядом с подписью того, кто подтвердил рейс. Лучше PNG с прозрачным фоном.</div>
          <div className="sig-box seal">{sig.seal ? <img src={sig.seal} alt="Печать" /> : <span className="muted small">Печать не загружена</span>}</div>
          <div className="row">
            <button onClick={() => upload(f => run(async () => saveSeal(await fileToDataUrl(f, 400, 400))))}>Загрузить печать</button>
            {sig.seal && <button className="ghost" disabled={busy} onClick={() => saveSeal(null)}>Убрать</button>}
          </div>
        </div>
      )}
      <ErrorBox error={error} />
      {drawing && <SignaturePad onClose={() => setDrawing(false)} onSave={img => { saveSig(img); setDrawing(false) }} />}
    </div>
  )
}

/** Draw a signature with the mouse or a finger; saved as a transparent PNG cropped to the strokes */
function SignaturePad({ onClose, onSave }: { onClose: () => void; onSave: (img: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [empty, setEmpty] = useState(true)
  const last = useRef<[number, number] | null>(null)

  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#13306b'
    const pos = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect()
      return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height]
    }
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); last.current = pos(e) }
    const move = (e: PointerEvent) => {
      if (!last.current) return
      const p = pos(e)
      ctx.beginPath(); ctx.moveTo(...last.current); ctx.lineTo(...p); ctx.stroke()
      last.current = p; setEmpty(false)
    }
    const up = () => { last.current = null }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    return () => {
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up)
    }
  }, [])

  const clear = () => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setEmpty(true) }
  const save = () => {
    const c = ref.current!
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    }
    const pad = 6
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad)
    const out = document.createElement('canvas')
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1
    out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
    onSave(out.toDataURL('image/png'))
  }

  return (
    <Modal title="Нарисуйте подпись" onClose={onClose}>
      <div className="muted small">Распишитесь мышкой или пальцем в рамке.</div>
      <canvas ref={ref} width={600} height={220} className="sig-pad mt" />
      <div className="row mt between">
        <button className="ghost" onClick={clear}>Очистить</button>
        <div className="row">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={empty} onClick={save}>Сохранить подпись</button>
        </div>
      </div>
    </Modal>
  )
}
