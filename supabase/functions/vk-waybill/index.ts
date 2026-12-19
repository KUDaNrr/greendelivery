// Supabase Edge Function: sends a waybill picture to the staff VK chat from the company community.
// The browser renders the picture and sends it here with the user's session; the database checks the
// right ("waybills") and gives the caption, and only this function (service role) can read the
// community key from Vault (vk_group_token). The key needs the rights "Сообщения" and "Фотографии".
// Deploy: Supabase → Edge Functions → Deploy a new function → Via editor, name vk-waybill, paste this file.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const VK_HINTS: Record<number, string> = {
  5: 'неверный ключ группы',
  7: 'у ключа нет нужных прав: создайте ключ с правами «Сообщения сообщества» и «Фотографии»',
  15: 'у ключа нет нужных прав: создайте ключ с правами «Сообщения сообщества» и «Фотографии»',
  27: 'у ключа нет нужных прав: создайте ключ с правами «Сообщения сообщества» и «Фотографии»',
  901: 'группе нельзя писать в эту беседу',
  917: 'группы нет в беседе или неверный номер беседы',
}

async function vk(method: string, params: Record<string, string>) {
  const r = await fetch('https://api.vk.com/method/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, v: '5.199' }),
  })
  const j = await r.json()
  if (j.error) {
    const code = j.error.error_code as number
    throw new Error(`ВК ответил ошибкой ${code}: ${j.error.error_msg}${VK_HINTS[code] ? ` (${VK_HINTS[code]})` : ''}`)
  }
  return j.response
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { waybill_id, image } = await req.json()
    if (!waybill_id || typeof image !== 'string' || image.length > 10_000_000) return json({ error: 'Неверный запрос' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anon = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY')!
    const rpc = async (fn: string, args: unknown, key: string, auth: string) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.message ?? 'Ошибка базы данных')
      return j
    }

    // 1) as the user: right check + caption + chat
    const prep = await rpc('vk_waybill_prepare', { wid: waybill_id }, anon, req.headers.get('Authorization') ?? '')
    // 2) as the service: the community key
    const token = await rpc('vk_group_token', {}, service, `Bearer ${service}`)
    if (!token) throw new Error('Ключ группы не найден в Vault (имя vk_group_token)')
    const peer = String(prep.peer_id)

    // 3) upload the picture and send it
    const server = await vk('photos.getMessagesUploadServer', { access_token: token, peer_id: peer })
    const bytes = Uint8Array.from(atob(image), c => c.charCodeAt(0))
    const form = new FormData()
    form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'waybill.jpg')
    const up = await (await fetch(server.upload_url, { method: 'POST', body: form })).json()
    if (!up.photo || up.photo === '[]') throw new Error('ВК не принял картинку')
    const [p] = await vk('photos.saveMessagesPhoto', { access_token: token, photo: up.photo, server: String(up.server), hash: up.hash })
    await vk('messages.send', {
      access_token: token, peer_id: peer, random_id: String(Math.floor(Math.random() * 2147483647)),
      message: prep.caption, attachment: `photo${p.owner_id}_${p.id}${p.access_key ? '_' + p.access_key : ''}`,
      disable_mentions: '1', dont_parse_links: '1',
    })
    return json({ ok: true })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) })
  }
})
