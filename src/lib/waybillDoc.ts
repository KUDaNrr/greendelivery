// Printable waybill: one HTML template, saved as PDF, PNG (for VK / Discord) or Word (.doc).
// Heavy libraries (html2canvas, jsPDF) load only when someone presses a download button.

export interface WaybillDoc {
  company: string
  number: number
  status: string
  created: string
  started: string
  finished: string
  approved: string
  from: string
  to: string
  stops: string[]
  cargo: string
  client: string
  weight: number
  service: string
  modifiers: string[]
  crew: { driver: string; vehicle: string; call: string }[]
  price: string
  notes: string
  dispatcher: string
  approvedBy: string
  /** Signature pictures (data URLs); a driver's appears only after they signed */
  signs?: { dispatcher?: string; approver?: string; seal?: string; drivers: { name: string; img?: string }[] }
}

/** Name, then the signature line with the signature picture (and the seal) drawn over it */
const safeImg = (u?: string) => (u && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : undefined)

function signLine(name: string, img?: string, seal?: string) {
  img = safeImg(img); seal = safeImg(seal)
  const sig = img ? `<img src="${img}" style="position:absolute;left:4px;bottom:-6px;height:46px;max-width:190px">` : ''
  const st = seal ? `<img src="${seal}" style="position:absolute;right:6px;bottom:-30px;height:92px;width:92px;object-fit:contain;opacity:.88">` : ''
  return `${name}<div style="position:relative;height:40px;margin-top:4px;border-bottom:1px solid #13201b">${sig}${st}</div>`
}

function driverSigns(d: WaybillDoc, drivers: string[]) {
  const list = d.signs?.drivers.length ? d.signs.drivers : drivers.map(name => ({ name, img: undefined as string | undefined }))
  if (!list.length) return signLine('')
  return list.map(x => signLine(esc(x.name), x.img)).join('<div style="height:6px"></div>')
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const nl = (s: string) => esc(s).replace(/\n/g, '<br>')

/** The document body with inline styles (works in Word as well as in the browser).
 *  Laid out like a real-life truck waybill form, simplified. */
export function waybillHtml(d: WaybillDoc) {
  const B = 'border:1px solid #13201b'
  const cell = (k: string, v: string, span = 1) =>
    `<td style="${B};padding:7px 9px;vertical-align:top" colspan="${span}"><div style="font-size:10px;color:#5b6b64;text-transform:uppercase">${k}</div><div style="font-size:14px;font-weight:700;min-height:18px">${v || '&nbsp;'}</div></td>`
  const section = (t: string) => `<tr><td colspan="4" style="${B};background:#e6f4ec;padding:5px 9px;font-size:12px;font-weight:800;letter-spacing:.5px">${t}</td></tr>`
  const vehicles = d.crew.map(c => esc(c.vehicle)).filter(Boolean)
  const drivers = d.crew.map(c => esc(c.driver)).filter(Boolean)
  return `<div style="font-family:Arial,'Segoe UI',sans-serif;color:#13201b;width:760px;padding:34px 38px;background:#fff;box-sizing:border-box">
  <table style="width:100%;border-collapse:collapse"><tr>
    <td style="vertical-align:middle"><span style="display:inline-block;width:40px;height:40px;line-height:40px;text-align:center;border-radius:10px;background:#2ecc71;color:#07140d;font-weight:800;font-size:24px">G</span>
      <span style="font-size:20px;font-weight:800;margin-left:8px;vertical-align:middle">${esc(d.company)}</span></td>
    <td style="text-align:right;vertical-align:middle;font-size:12px;color:#5b6b64">Статус: <b style="color:#0f6b45">${esc(d.status)}</b></td>
  </tr></table>
  <div style="text-align:center;margin:18px 0 14px"><div style="font-size:24px;font-weight:800;letter-spacing:1px">ПУТЕВОЙ ЛИСТ № ${d.number}</div>
    <div style="font-size:13px">грузового автомобиля · от ${esc(d.created)}</div></div>
  <table style="width:100%;border-collapse:collapse">
    ${section('ТРАНСПОРТ И ВОДИТЕЛЬ')}
    <tr>${cell(d.crew.length > 1 ? 'Водители' : 'Водитель', drivers.join('<br>') || '—', 2)}${cell('Транспорт', vehicles.join('<br>') || '—', 2)}</tr>
    ${section('МАРШРУТ')}
    <tr>${cell('Пункт отправления', esc(d.from), 2)}${cell('Пункт назначения', esc(d.to), 2)}</tr>
    ${d.stops.length ? `<tr>${cell('Промежуточные пункты', d.stops.map(esc).join(' → '), 4)}</tr>` : ''}
    ${section('ВРЕМЯ')}
    <tr>${cell('Выдан', esc(d.created))}${cell('Выезд', esc(d.started))}${cell('Прибытие', esc(d.finished))}${cell('Подтверждён', esc(d.approved))}</tr>
    ${section('ГРУЗ')}
    <tr>${cell('Заказчик / получатель', esc(d.client), 2)}${cell('Наименование груза', esc(d.cargo), 1)}${cell('Вес', d.weight ? `${d.weight} т` : '—', 1)}</tr>
    <tr>${cell('Услуга', esc(d.service) + (d.modifiers.length ? `<span style="font-weight:400"> (${esc(d.modifiers.join(', '))})</span>` : ''), 3)}${cell('Стоимость', esc(d.price), 1)}</tr>
    ${d.notes ? `<tr>${cell('Особые отметки', nl(d.notes), 4)}</tr>` : ''}
    ${section('ПОДПИСИ')}
    <tr>${cell('Путевой лист выдал (диспетчер)', signLine(esc(d.dispatcher), d.signs?.dispatcher), 2)}${cell(drivers.length > 1 ? 'Путевой лист получили (водители)' : 'Путевой лист получил (водитель)', driverSigns(d, drivers), 2)}</tr>
    <tr>${cell('Груз сдал / принял (заказчик)', signLine(esc(d.client)), 2)}${cell('Рейс подтвердил', signLine(esc(d.approvedBy), d.signs?.approver, d.signs?.seal), 2)}</tr>
  </table>
  <div style="margin-top:22px;font-size:10px;color:#8a9a93;text-align:center">Игровой документ сервера GreenTech RolePlay (CRMP). Компания и события вымышлены, все совпадения случайны.</div>
</div>`
}

const fileBase = (d: WaybillDoc) => `GreenDelivery_putevoy_list_${d.number}` // ASCII: some browsers drop non-Latin file names

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click()
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href) }, 10000)
}

async function render(d: WaybillDoc) {
  const { default: html2canvas } = await import('html2canvas-pro')
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff'
  host.innerHTML = waybillHtml(d)
  document.body.appendChild(host)
  try {
    return await html2canvas(host.firstElementChild as HTMLElement, { scale: 2, backgroundColor: '#ffffff', logging: false })
  } finally { host.remove() }
}

export async function downloadPng(d: WaybillDoc) {
  const canvas = await render(d)
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('Не удалось сделать картинку')
  save(blob, fileBase(d) + '.png')
}

export async function downloadPdf(d: WaybillDoc) {
  const [canvas, { jsPDF }] = await Promise.all([render(d), import('jspdf')])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const pw = 210, ph = 297, margin = 8
  const w = pw - margin * 2, h = (canvas.height * w) / canvas.width
  const img = canvas.toDataURL('image/jpeg', 0.92)
  // Tall documents continue on further pages
  let y = 0
  for (let page = 0; y < h; page++) {
    if (page) pdf.addPage()
    pdf.addImage(img, 'JPEG', margin, margin - y, w, h)
    y += ph - margin * 2
  }
  pdf.setProperties({ title: `Путевой лист №${d.number}` })
  save(pdf.output('blob'), fileBase(d) + '.pdf')
}

export function downloadDoc(d: WaybillDoc) {
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Путевой лист №${d.number}</title></head><body>${waybillHtml(d)}</body></html>`
  save(new Blob(['\ufeff', html], { type: 'application/msword' }), fileBase(d) + '.doc')
}

/** JPEG of the form as base64 (no data: prefix), for sending to VK */
export async function jpegBase64(d: WaybillDoc) {
  const canvas = await render(d)
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
}
