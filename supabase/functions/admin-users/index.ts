// Admin-only user management. Deploy: supabase functions deploy admin-users
// Uses the service role key that Supabase injects on the server. Never sets or returns passwords.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
    'Access-Control-Allow-Origin': Deno.env.get('APP_URL') ?? '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const ROLES = ['admin', 'founder', 'counsellor'];

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return reply({ error: 'Please sign in again.' }, 401);
    const { data: me } = await db.from('profiles').select('role,is_active,institute_id').eq('id', user.id).single();
    if (me?.role !== 'admin' || !me.is_active) return reply({ error: 'Admins only.' }, 403);

    const body = await req.json().catch(() => ({}));
    const audit = (action: string, recordId: string, details: unknown = null) =>
        db.from('audit_log').insert({ institute_id: me.institute_id, actor_id: user.id, action, table_name: 'users', record_id: recordId, details });
    const redirectTo = Deno.env.get('APP_URL');

    if (body.action === 'invite') {
        const email = String(body.email ?? '').trim().toLowerCase();
        const fullName = String(body.fullName ?? '').trim();
        if (!email.includes('@') || !fullName || !ROLES.includes(body.role)) return reply({ error: 'Enter name, email and role.' }, 400);
        const saved = await db.from('invites').upsert({ email, full_name: fullName, role: body.role, invited_by: user.id, institute_id: me.institute_id });
        if (saved.error) return reply({ error: saved.error.message }, 400);
        const { error } = await db.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error) {
            await db.from('invites').delete().eq('email', email);
            return reply({ error: error.message }, 400);
        }
        await audit('INVITE', email, { role: body.role });
        return reply({ ok: true });
    }

    const { data: target } = await db.from('profiles').select('id,email,role,is_active').eq('id', String(body.userId ?? '')).eq('institute_id', me.institute_id).single();
    if (!target) return reply({ error: 'User not found.' }, 404);

    if (body.action === 'update') {
        const changes: Record<string, unknown> = {};
        if (ROLES.includes(body.role)) changes.role = body.role;
        if (typeof body.isActive === 'boolean') changes.is_active = body.isActive;
        if (target.id === user.id) return reply({ error: 'You cannot change your own role or status.' }, 400);
        const { error } = await db.from('profiles').update(changes).eq('id', target.id);
        if (error) return reply({ error: error.message }, 400);
        await audit('ACCESS_CHANGE', target.id, changes);
        return reply({ ok: true });
    }

    if (body.action === 'reset') {
        const { error } = await db.auth.resetPasswordForEmail(target.email, { redirectTo });
        if (error) return reply({ error: error.message }, 400);
        await audit('PASSWORD_RESET_SENT', target.id);
        return reply({ ok: true });
    }

    return reply({ error: 'Unknown action.' }, 400);
});
