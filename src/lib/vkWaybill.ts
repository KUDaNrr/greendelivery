// Sends the waybill picture to the staff VK chat through the edge function vk-waybill.
import { supabase } from './backend'
import type { WaybillDoc } from './waybillDoc'

export async function sendWaybillToVk(waybillId: string, d: WaybillDoc) {
  if (!supabase) throw new Error('В демо-режиме отправка в ВК не работает')
  const { jpegBase64 } = await import('./waybillDoc')
  const image = await jpegBase64(d)
  const { data, error } = await supabase.functions.invoke('vk-waybill', { body: { waybill_id: waybillId, image } })
  if (error) {
    const status = (error as { context?: Response }).context?.status
    if (status === 404) throw new Error('На сервере не установлена функция vk-waybill (Supabase → Edge Functions)')
    let msg = ''
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* not json */ }
    throw new Error(msg || 'Не удалось отправить путевой лист в ВК: ' + error.message)
  }
  if (data?.error) throw new Error(data.error)
}
