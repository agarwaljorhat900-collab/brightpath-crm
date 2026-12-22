import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { Lead, Profile, UserRole } from '../../types';

interface Props {
    profiles: Profile[];
    leads: Lead[];
    isLive: boolean;
    currentUserId: string;
    onChanged: () => void;
}

interface AuditRow { id: number; actor_id: string | null; action: string; table_name: string; created_at: string }

const card: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 };
const field: React.CSSProperties = { padding: 10, border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', minWidth: 0, width: '100%', boxSizing: 'border-box' };
const row: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid #f1f5f9' };
const small: React.CSSProperties = { padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', cursor: 'pointer' };
const ROLES: UserRole[] = ['admin', 'founder', 'counsellor'];
const when = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' });

export const AdminPanel: React.FC<Props> = ({ profiles, leads, isLive, currentUserId, onChanged }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<UserRole>('counsellor');
    const [search, setSearch] = useState('');
    const [audit, setAudit] = useState<AuditRow[]>([]);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');

    const loadAudit = useCallback(async () => {
        if (!supabase || !isLive) return;
        const { data } = await supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(50);
        setAudit((data as AuditRow[]) ?? []);
    }, [isLive]);
    useEffect(() => { loadAudit(); }, [loadAudit]);

    const call = async (body: Record<string, unknown>, done: string) => {
        if (!supabase || !isLive) { setMsg('Sign in as Admin to make changes (demo mode is read-only).'); return false; }
        setBusy(true);
        const { data, error } = await supabase.functions.invoke('admin-users', { body });
        setBusy(false);
        let problem: string | undefined = data?.error;
        if (error) {
            const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
            problem = detail?.error ?? error.message;
        }
        setMsg(problem ?? done);
        if (!problem) { onChanged(); loadAudit(); }
        return !problem;
    };

    const invite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (await call({ action: 'invite', fullName: name, email, role }, `Invitation sent to ${email}`)) {
            setName(''); setEmail('');
        }
    };

    const deleteLead = async (lead: Lead) => {
        if (!supabase || !isLive) return setMsg('Demo mode is read-only.');
        if (!window.confirm(`Delete ${lead.full_name} and their follow-ups? This cannot be undone.`)) return;
        const { error } = await supabase.from('leads').delete().eq('id', lead.id);
        setMsg(error ? error.message : 'Enquiry deleted');
        if (!error) { onChanged(); loadAudit(); }
    };

    const q = search.trim().toLowerCase();
    const matches = q ? leads.filter((l) => `${l.full_name} ${l.phone}`.toLowerCase().includes(q)).slice(0, 10) : [];

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ ...card, background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <h1 style={{ margin: 0, fontSize: '1.3rem', color: '#fff' }}>Admin Panel</h1>
                <span style={{ background: '#dc2626', borderRadius: 20, padding: '4px 12px', fontSize: '0.75rem', fontWeight: 700 }}>Admin</span>
            </div>

            {msg && <div role="status" style={{ ...card, background: '#eef2ff' }}>{msg}</div>}

            <form onSubmit={invite} style={{ ...card, display: 'grid', gap: 8 }}>
                <h3 style={{ margin: 0 }}>Invite a user</h3>
                <input style={field} required placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
                <input style={field} required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <select style={field} aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                    {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <button className="btn-primary" disabled={busy} style={{ justifyContent: 'center' }}>Send invitation</button>
            </form>

            <div style={card}>
                <h3 style={{ marginTop: 0 }}>Users and roles</h3>
                {profiles.map((p) => {
                    const self = p.id === currentUserId;
                    const active = p.is_active !== false;
                    return (
                        <div key={p.id} style={row}>
                            <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                                <strong>{p.full_name}</strong>{!active && ' (deactivated)'}
                                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{p.email}</div>
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <select style={{ ...small }} aria-label={`Role of ${p.full_name}`} disabled={busy || self} value={p.role}
                                    onChange={(e) => call({ action: 'update', userId: p.id, role: e.target.value }, 'Role updated')}>
                                    {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                </select>
                                <button type="button" style={small} disabled={busy || self}
                                    onClick={() => call({ action: 'update', userId: p.id, isActive: !active }, active ? 'User deactivated' : 'User activated')}>
                                    {active ? 'Deactivate' : 'Activate'}
                                </button>
                                <button type="button" style={small} disabled={busy}
                                    onClick={() => supabase?.functions.invoke('password-otp', { body: { action: 'request', email: p.email } })
                                        .then(() => setMsg('Code sent. They enter it under "Forgot password".'))}>
                                    Send reset email
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div style={card}>
                <h3 style={{ marginTop: 0 }}>Delete an enquiry</h3>
                <input style={field} placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
                {matches.map((l) => (
                    <div key={l.id} style={row}>
                        <span>{l.full_name} · {l.phone}</span>
                        <button type="button" style={{ ...small, color: '#b91c1c' }} onClick={() => deleteLead(l)}>Delete</button>
                    </div>
                ))}
            </div>

            <div style={card}>
                <h3 style={{ marginTop: 0 }}>Audit trail (latest 50)</h3>
                {audit.length === 0 && <p style={{ color: '#64748b' }}>No entries yet.</p>}
                {audit.map((a) => (
                    <div key={a.id} style={row}>
                        <span>{a.action} · {a.table_name} · {profiles.find((p) => p.id === a.actor_id)?.full_name ?? 'System'}</span>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{when(a.created_at)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};
