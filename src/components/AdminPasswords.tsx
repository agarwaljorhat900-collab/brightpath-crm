import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type Profile = { id: string; email: string | null; full_name?: string | null; role?: string | null };

export function AdminPasswords() {
    const [users, setUsers] = useState<Profile[]>([]);
    const [search, setSearch] = useState("");
    const [pwds, setPwds] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState<string | null>(null);
    const [msg, setMsg] = useState({ ok: true, text: "" });

    useEffect(() => {
        supabase?.from("profiles").select("*").then(({ data, error }) => {
            if (error) setMsg({ ok: false, text: error.message });
            else setUsers((data as Profile[]) ?? []);
        });
    }, []);

    async function setPassword(u: Profile) {
        const newPassword = pwds[u.id] ?? "";
        if (!supabase) return;
        if (newPassword.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
        setBusy(u.id);
        const { data, error } = await supabase.functions.invoke("admin-set-password", {
            body: { userId: u.id, newPassword },
        });
        setBusy(null);
        const problem = error?.message ?? data?.error;
        if (problem) return setMsg({ ok: false, text: problem });
        setPwds({ ...pwds, [u.id]: "" });
        setMsg({ ok: true, text: `Password changed for ${u.full_name ?? u.email}. Share it with them privately.` });
    }

    async function sendLink(email: string) {
        if (!supabase) return;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `Reset link sent to ${email}` });
    }

    const shown = users.filter((u) =>
        `${u.full_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div style={{ padding: 16, fontFamily: "system-ui, sans-serif" }}>
            <h2 style={{ marginTop: 0 }}>Staff passwords</h2>
            <input placeholder="Search by name or email" value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ width: "100%", padding: 10, marginBottom: 12, border: "1px solid #cbd5e1", borderRadius: 8, boxSizing: "border-box" }} />

            {shown.map((u) => (
                <div key={u.id} style={{ padding: "10px 0", borderBottom: "1px solid #e2e8f0" }}>
                    <strong>{u.full_name ?? u.email}</strong>{" "}
                    <small style={{ color: "#64748b" }}>{u.role}</small>
                    <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                        <input type="text" placeholder="New password (8+ characters)"
                            value={pwds[u.id] ?? ""} onChange={(e) => setPwds({ ...pwds, [u.id]: e.target.value })}
                            style={{ flex: 1, minWidth: 160, padding: 8, border: "1px solid #cbd5e1", borderRadius: 8 }} />
                        <button disabled={busy === u.id} onClick={() => setPassword(u)}
                            style={{ padding: "8px 12px", border: 0, borderRadius: 8, background: "#2563eb", color: "#fff" }}>
                            {busy === u.id ? "Saving…" : "Set password"}
                        </button>
                        {u.email && (
                            <button onClick={() => sendLink(u.email!)}
                                style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
                                Email link
                            </button>
                        )}
                    </div>
                </div>
            ))}
            {msg.text && <p style={{ color: msg.ok ? "#15803d" : "#b91c1c" }}>{msg.text}</p>}
        </div>
    );
}