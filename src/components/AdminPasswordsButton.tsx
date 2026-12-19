import { AdminChangePassword } from "./AdminChangePassword";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { AdminPasswords } from "./AdminPasswords";

export function AdminPasswordsButton() {
    const { role } = useAuth();
    const [open, setOpen] = useState(false);
    if (role !== "admin") return null;

    return (
        <>
            <button onClick={() => setOpen(true)}
                style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", cursor: "pointer" }}>
                Staff passwords
            </button>
            {open && (
                <div onClick={() => setOpen(false)}
                    style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
                    <div onClick={(e) => e.stopPropagation()}
                        style={{ background: "#fff", borderRadius: 16, width: "min(680px, 92vw)", maxHeight: "85vh", overflowY: "auto" }}>
                        <AdminChangePassword />
                        <AdminPasswords />
                        <div style={{ padding: "0 16px 16px", textAlign: "right" }}>
                            <button onClick={() => setOpen(false)}>Close</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}