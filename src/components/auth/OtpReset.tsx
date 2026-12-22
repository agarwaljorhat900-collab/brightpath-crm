import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabaseClient';

export function OtpReset({ initialEmail = '', onBack }: { initialEmail?: string; onBack: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return setMsg('Supabase is not configured.');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('password-otp', {
      body: { action: step === 'email' ? 'request' : 'reset', email, code, password },
    });
    setBusy(false);
    const problem = error?.message ?? data?.error;
    setMsg(problem ?? data.message);
    if (!problem) setStep(step === 'email' ? 'code' : 'done');
  }

  return (
    <form onSubmit={submit} className="stack">
      {msg && <p role="status">{msg}</p>}
      {step === 'email' && <input type="email" required placeholder="Your work email" value={email} onChange={(e) => setEmail(e.target.value)} />}
      {step === 'code' && (
        <>
          <input inputMode="numeric" pattern="\d{4}" maxLength={4} required placeholder="4-digit code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          <input type="password" required minLength={8} placeholder="New password (8+ characters)" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </>
      )}
      {step !== 'done' && <button className="btn-primary" disabled={busy}>{step === 'email' ? 'Send code' : 'Set new password'}</button>}
      {step === 'code' && <button type="button" className="btn" onClick={() => { setStep('email'); setMsg(''); }}>Resend code</button>}
      <button type="button" className="btn" onClick={onBack}>{step === 'done' ? 'Continue' : 'Back'}</button>
    </form>
  );
}
