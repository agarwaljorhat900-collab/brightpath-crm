import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { fmtDate, fmtTime, inr } from '../../lib/format';
import { waLink } from '../messaging/contact';

type PublicBatch = { id: string; name: string; course: string; days: string; start_time: string; end_time: string; fees: number; start_date: string | null; seats_left: number };
type Info = { name: string; slug: string; logo_url: string | null; phone: string | null; greeting: string; chat_enabled: boolean; batch_id?: string; batches: PublicBatch[] };
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void } } }

const nextClass = (b: PublicBatch) => {
  const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const start = b.start_date ? new Date(`${b.start_date}T00:00:00+05:30`).getTime() : 0;
  for (let i = 0; i < 15; i++) {
    const t = new Date(Math.max(Date.now(), start) + i * 86400000);
    const ist = new Date(t.getTime() + 330 * 60000);
    const date = ist.toISOString().slice(0, 10);
    if (b.days.toLowerCase().includes(names[ist.getUTCDay()]) && new Date(`${date}T${b.start_time}+05:30`).getTime() > Date.now()) return fmtDate(`${date}T12:00:00+05:30`);
  }
  return '';
};

export function PublicPage({ slug, token }: { slug?: string; token?: string }) {
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [form, setForm] = useState({ name: '', phone: '', course: '', consent: false });
  const [leadId, setLeadId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [chat, setChat] = useState<{ me: boolean; text: string }[]>([]);
  const [question, setQuestion] = useState('');
  const [sessionId] = useState(() => crypto.randomUUID());
  const [source, setSource] = useState('Website Form');

  useEffect(() => {
    if (!supabase) return setInfo(null);
    const call = token ? supabase.rpc('public_batch', { p_token: token }) : supabase.rpc('public_institute', { p_slug: slug });
    call.then(({ data }) => setInfo((data as Info) ?? null));
  }, [slug, token]);

  if (info === undefined) return <p className="public">Loading…</p>;
  if (!info || !supabase) return <p className="public">This page is not available.</p>;
  const db = supabase;
  const batches = info.batch_id ? info.batches.filter((b) => b.id === info.batch_id) : info.batches;
  const wa = (text: string) => info.phone && <a className="btn-wa" href={waLink(info.phone, text)} target="_blank" rel="noreferrer">Chat with counsellor on WhatsApp</a>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await db.rpc('submit_enquiry', { p_slug: info!.slug, p_name: form.name, p_phone: form.phone, p_course: form.course, p_consent: form.consent, p_source: source });
    if (error) return setMsg(error.message);
    setLeadId(data as string); setMsg('');
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion(''); setSource('Chatbot'); setChat((c) => [...c, { me: true, text: q }]);
    const { data, error } = await db.functions.invoke('chat', { body: { slug: info!.slug, question: q, sessionId, leadId } });
    setChat((c) => [...c, { me: false, text: error ? 'Chat is unavailable. Please use WhatsApp or Call.' : data.answer }]);
  }

  async function payFees(b: PublicBatch) {
    const { data, error } = await db.functions.invoke('payments', { body: { action: 'order', batchId: b.id, leadId } });
    if (error || data.error) return setMsg(data?.error ?? 'Could not start the payment.');
    if (data.full) return setMsg('This batch is full. Message us to join the waitlist; no payment is taken.');
    if (!window.Razorpay) {
      await new Promise<void>((ok) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => ok(); document.body.appendChild(s); });
    }
    new window.Razorpay!({ key: data.keyId, order_id: data.orderId, amount: data.amount, name: info!.name, prefill: { name: form.name, contact: form.phone },
      handler: async () => { // only asks the server; the webhook decides
        setMsg('Checking your payment…');
        for (let i = 0; i < 10; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const { data: s } = await db.functions.invoke('payments', { body: { action: 'status', orderId: data.orderId, leadId } });
          if (s?.status === 'paid') return setMsg(`Payment confirmed. You are in ${b.name}: ${b.days}, ${fmtTime(b.start_time)}.|paid|${b.name}`);
          if (s?.status === 'paid_waitlisted') return setMsg('Payment received, but the batch just filled. You are on the waitlist and we will contact you.');
        }
        setMsg('Payment not confirmed yet. Please message us before paying again.');
      } }).open();
  }

  const [note, paid, paidBatch] = msg.split('|');
  return (
    <div className="public stack">
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        {info.logo_url && <img src={info.logo_url} alt="" width={44} height={44} />}
        <h1>{info.name}</h1>
      </div>
      <div className="row">{wa(`Hi, I want to know about ${info.name}.`)}{info.phone && <a className="btn-call" href={`tel:${info.phone}`}>Call {info.phone}</a>}</div>
      {note && <p className="card" role="status">{note}</p>}
      {paid && wa(`Hi, I have paid for ${paidBatch}. Please confirm my batch timings.`)}

      {batches.map((b) => (
        <div key={b.id} className="card">
          <strong>{b.name}</strong> · {b.course}<br />
          {b.days}, {fmtTime(b.start_time)} to {fmtTime(b.end_time)}<br />
          Fees {inr(Number(b.fees))} · {b.seats_left > 0 ? `${b.seats_left} seats left` : 'Full (waitlist)'}
          {b.start_date && <><br />Starts {fmtDate(b.start_date)}</>}
          {nextClass(b) && <><br />Next class {nextClass(b)}</>}
          {leadId && b.seats_left > 0 && Number(b.fees) > 0 && <div><button className="btn" onClick={() => payFees(b)}>Pay fees</button></div>}
        </div>
      ))}

      {!token && (leadId ? (
        <div className="card stack"><strong>Thank you! We will contact you soon.</strong>
          {info.phone && <a className="btn-wa" href={waLink(info.phone, `Hi, I am ${form.name}. I just sent an enquiry.`)}>Chat on WhatsApp</a>}
        </div>
      ) : null)}

      {!leadId && (
        <form className="card stack" onSubmit={submit}>
          <strong>Enquire</strong>
          <input required placeholder="Your name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input required type="tel" placeholder="Mobile number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input placeholder="Course you want" value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} />
          <label><input type="checkbox" required checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} /> I agree to be contacted</label>
          <button className="btn-primary">Send enquiry</button>
        </form>
      )}

      {info.chat_enabled && (
        <div className="card stack">
          <strong>Ask us</strong><small>Chats are saved.</small>
          <p>{info.greeting}</p>
          {chat.map((m, i) => <p key={i} style={{ textAlign: m.me ? 'right' : 'left' }}>{m.text}</p>)}
          <form className="row" onSubmit={send}>
            <input style={{ flex: 1 }} maxLength={500} placeholder="Timings, fees, seats…" value={question} onChange={(e) => setQuestion(e.target.value)} />
            <button className="btn">Send</button>
          </form>
        </div>
      )}
    </div>
  );
}
