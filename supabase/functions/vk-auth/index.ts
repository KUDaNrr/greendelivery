// Supabase Edge Function: exchanges a VK ID authorization code for a Supabase session.
// Secrets: VK_CLIENT_ID (and SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY, set automatically).
// Deploy: supabase functions deploy vk-auth --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { code, device_id, code_verifier, redirect_uri, state } = await req.json()
    const clientId = Deno.env.get('VK_CLIENT_ID')!
    if (!code || !device_id || !code_verifier || !redirect_uri) return json({ error: 'bad request' }, 400)

    // 1) code -> access token
    const tokenRes = await fetch('https://id.vk.com/oauth2/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, code_verifier, client_id: clientId,
        device_id, redirect_uri, state: state ?? '',
      }),
    })
    const token = await tokenRes.json()
    if (!token.access_token) return json({ error: token.error_description || token.error || 'vk token error' }, 401)

    // 2) access token -> profile
    const infoRes = await fetch('https://id.vk.com/oauth2/user_info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, access_token: token.access_token }),
    })
    const info = await infoRes.json()
    const u = info.user
    if (!u?.user_id) return json({ error: 'vk profile error' }, 401)

    // 3) find or create the Supabase user for this VK account, then issue a one-time login token
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const email = `vk${u.user_id}@vk.greendelivery.local`
    const meta = {
      vk_id: String(u.user_id), first_name: u.first_name ?? '', last_name: u.last_name ?? '',
      avatar_url: u.avatar ?? '', vk_url: `https://vk.com/id${u.user_id}`,
    }
    const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta })
    if (created.error && !/already|registered|exists/i.test(created.error.message)) {
      return json({ error: created.error.message }, 500)
    }
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (link.error) return json({ error: link.error.message }, 500)
    if (link.data.user && !created.data.user) {
      await admin.auth.admin.updateUserById(link.data.user.id, { user_metadata: meta })
    }
    return json({ token_hash: link.data.properties.hashed_token })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
