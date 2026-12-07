// Parsing of the game's leader panel table (ЛК → Панель лидера) for weekly online import.
import { today } from './calc'

export interface ParsedRow { nickname: string; game_rank: string; minutes: number; last_login: string | null }

/** Parse rows like "Roma_Kudan  Директор [Рук-во ТК]  57 мин.  7.12.2026" (tabs or spaces) */
export function parseLeaderPanel(text: string): ParsedRow[] {
  const out: ParsedRow[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    const nick = line.match(/^([A-Za-z]+_[A-Za-z]+)\b/)
    if (!nick) continue
    let rest = line.slice(nick[0].length)
    const date = rest.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/)
    if (date) rest = rest.slice(0, date.index)
    const timeRe = /((\d+)\s*(д|дн|день|дня|дней)\.?\s*)?((\d+)\s*ч\.?\s*)?((\d+)\s*мин\.?)?\s*$/
    const t = rest.match(timeRe)
    let minutes = 0
    if (t && t[0].trim()) {
      minutes = (Number(t[2] || 0) * 24 + Number(t[5] || 0)) * 60 + Number(t[7] || 0)
      rest = rest.slice(0, t.index)
    }
    out.push({
      nickname: nick[1],
      game_rank: rest.replace(/\s+/g, ' ').trim(),
      minutes,
      last_login: date ? `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}` : null,
    })
  }
  return out
}

export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`)

/** Monday of the week containing the given YYYY-MM-DD */
export function weekStart(day = today()) {
  const d = new Date(day + 'T12:00:00')
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

