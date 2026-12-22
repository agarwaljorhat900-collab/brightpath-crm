// Provider hook, OFF unless the secret WHATSAPP_API_ENABLED=true.
// Add a provider by writing one function in `providers` and setting WHATSAPP_PROVIDER.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Send = (to: string, text: string) => Promise<Response>;
const providers: Record<string, Send> = {
  // Meta Cloud API. Free-form text only works inside the 24-hour customer window.
  meta: (to, text) => fetch(`https://graph.facebook.com/v21.0/${Deno.env.get('WHATSAPP_PHONE_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
  }),
};

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: { user } } = await db.auth.getUser(req.headers.get('Authorization')?.replace('Bearer ', '') ?? '');
  const { data: me } = user ? await db.from('profiles').select('role,is_active').eq('id', user.id).single() : { data: null };
  if (!me?.is_active || !['admin', 'founder'].includes(me.role)) return new Response('Forbidden', { status: 403 });
  const send = providers[Deno.env.get('WHATSAPP_PROVIDER') ?? ''];
  if (Deno.env.get('WHATSAPP_API_ENABLED') !== 'true' || !send) return new Response('Disabled', { status: 409 });
  const { to, text } = await req.json();
  const res = await send(String(to), String(text).slice(0, 1000));
  return new Response(await res.text(), { status: res.status });
});
