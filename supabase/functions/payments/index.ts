// Razorpay (use TEST keys first). Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, APP_URL.
// Deploy with --no-verify-jwt. Point the Razorpay webhook (event order.paid) at this function.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature');

  if (signature) { // webhook: the only path that marks anything as paid
    const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!secret) return reply({ error: 'not configured' }, 500);
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const bytes = new Uint8Array((signature.match(/../g) ?? []).map((h) => parseInt(h, 16)));
    if (!await crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(raw))) return reply({ error: 'bad signature' }, 401);
    const event = JSON.parse(raw);
    if (event.event !== 'order.paid') return reply({ ok: true });
    const payment = event.payload.payment.entity;
    const { data, error } = await db.rpc('fulfil_order', { p_order: event.payload.order.entity.id, p_payment: payment.id, p_paise: payment.amount });
    return error ? reply({ error: error.message }, 500) : reply({ result: data });
  }

  const { action, batchId, leadId, orderId } = JSON.parse(raw || '{}');
  if (action === 'status') {
    const { data } = await db.from('pay_orders').select('status').eq('order_id', String(orderId)).eq('lead_id', leadId).maybeSingle();
    return reply({ status: data?.status ?? 'unknown' });
  }
  const { data: batch } = await db.from('batches').select('id,fees,seats,institute_id,status').eq('id', batchId).maybeSingle();
  const { data: lead } = await db.from('leads').select('id,institute_id').eq('id', leadId).maybeSingle();
  if (!batch || !lead || batch.institute_id !== lead.institute_id || batch.status === 'closed' || !(batch.fees > 0)) return reply({ error: 'Not available.' });
  const { count } = await db.from('enrollments').select('id', { count: 'exact', head: true }).eq('batch_id', batch.id).eq('waitlisted', false);
  if ((count ?? 0) >= batch.seats) return reply({ full: true });
  const keyId = Deno.env.get('RAZORPAY_KEY_ID');
  if (!keyId) return reply({ error: 'Online payment is not set up yet.' });
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${keyId}:${Deno.env.get('RAZORPAY_KEY_SECRET')}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: Math.round(batch.fees * 100), currency: 'INR' }),
  });
  if (!res.ok) return reply({ error: 'Could not start the payment.' });
  const order = await res.json();
  await db.from('pay_orders').insert({ order_id: order.id, batch_id: batch.id, lead_id: lead.id, amount: batch.fees });
  return reply({ orderId: order.id, keyId, amount: order.amount });
});
