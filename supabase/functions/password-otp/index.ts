// Email OTP password reset. Secrets: OTP_PEPPER, RESEND_API_KEY, MAIL_FROM, APP_URL.
// Deploy with --no-verify-jwt (callers are signed out).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });
const SENT = 'If this email exists, a code was sent.';

async function hash(email: string, code: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('OTP_PEPPER')!),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${email}:${code}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!Deno.env.get('OTP_PEPPER')) return reply({ error: 'Password reset is not set up.' });
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  if (!email.includes('@')) return reply({ error: 'Enter a valid email.' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: person } = await db.from('profiles').select('id,is_active').eq('email', email).maybeSingle();

  if (body.action === 'request') {
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
    const { data: allowed } = await db.rpc('issue_otp', { p_email: email, p_hash: await hash(email, code) });
    if (allowed && person?.is_active) {
      const send = fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: Deno.env.get('MAIL_FROM'), to: email, subject: 'Your password reset code',
          text: `Your code is ${code}. It expires in 10 minutes. If you did not ask for it, ignore this email.` }),
      }).then(async (r) => { if (!r.ok) console.error('mail failed', await r.text()); });
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil(send);
    }
    return reply({ message: SENT });
  }

  const password = String(body.password ?? '');
  if (password.length < 8 || password.length > 72) return reply({ error: 'Use 8 to 72 characters.' });
  const { data: result } = await db.rpc('consume_otp', { p_email: email, p_hash: await hash(email, String(body.code ?? '')) });
  if (result === 'locked') return reply({ error: 'Too many wrong codes. Try again in 15 minutes.' });
  if (result !== 'ok' || !person?.is_active) return reply({ error: 'Wrong or expired code.' });
  const { error } = await db.auth.admin.updateUserById(person.id, { password });
  return reply(error ? { error: error.message } : { message: 'Password changed. You can sign in now.' });
});
