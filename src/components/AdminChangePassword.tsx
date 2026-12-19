import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabaseClient";

const field = {
    width: "100%", padding: "10px 12px", margin: "4px 0 12px",
    border: "1px solid #cbd5e1", borderRadius: 8, boxSizing: "border-box" as const,
};

export function AdminChangePassword() {
    const [email, setEmail] = useState("");
    const [pw, setPw] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState({ ok: true, text: "" });

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!supabase) return setMsg({ ok: false, text: "Supabase is not configured." });
        if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
        if (pw !== confirm) return setMsg({ ok: false, text: "Passwords do not match." });

        setBusy(true);
        const { data, error } = await supabase.functions.invoke("admin-set-password", {
            body: { email: email.trim(), newPassword: pw },
        });
        setBusy(false);

        const problem = error?.message ?? data?.error;
        if (problem) return setMsg({ ok: false, text: problem });
        setMsg({ ok: true, text: `Password changed for ${email.trim()}. Share it with them privately.` });
        setPw(""); setConfirm("");
    }

    return (
        <form onSubmit={submit} style={{ padding: 16, borderBottom: "1px solid #e2e8f0", fontFamily: "system-ui, sans-serif" }}>
            <h2 style={{ marginTop: 0 }}>Change staff password</h2>
            <label>Staff email
                <input style={field} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>New password
                <input style={field} type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
            <label>Confirm password
                <input style={field} type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </label>
            <button disabled={busy}
                style={{ width: "100%", padding: 12, border: 0, borderRadius: 8, background: "#2563eb", color: "#fff", fontWeight: 600 }}>
                {busy ? "Saving…" : "Change password"}
            </button>
            {msg.text && <p style={{ color: msg.ok ? "#15803d" : "#b91c1c" }}>{msg.text}</p>}
        </form>
    );
}