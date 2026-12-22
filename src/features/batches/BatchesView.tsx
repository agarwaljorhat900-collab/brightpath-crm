import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { Lead, UserRole } from '../../types';
import { fmtDate, inr, titleCase } from '../../lib/format';
import { ContactButtons, logClick, waLink } from '../messaging/contact';
import { Batch, Enrollment, Template, fillTemplate, timing } from './types';

const blank = { name: '', course: '', days: 'Mon, Wed, Fri', start_time: '17:00', end_time: '18:30', fees: '', trainer: '', start_date: '', seats: '30', status: 'open' };

export function BatchesView({ role, userId, leads, onChanged }: { role: UserRole; userId: string; leads: Lead[]; onChanged: () => void }) {
  const manage = role === 'admin' || role === 'founder';
  const [batches, setBatches] = useState<Batch[]>([]);
  const [rows, setRows] = useState<Enrollment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [queue, setQueue] = useState<string | null>(null); // template key
  const [sent, setSent] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [student, setStudent] = useState({ name: '', phone: '' });

  const load = useCallback(async () => {
    if (!supabase) return;
    const [b, e, t] = await Promise.all([
      supabase.from('batches').select('*').order('start_date'),
      supabase.from('enrollments').select('*, students(full_name, phone)'),
      supabase.from('templates').select('key,title,body').order('title'),
    ]);
    const problem = b.error ?? e.error ?? t.error;
    if (problem) setMsg(problem.message);
    setBatches((b.data as Batch[]) ?? []);
    setRows((e.data as unknown as Enrollment[]) ?? []);
    setTemplates((t.data as Template[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!supabase || userId.startsWith('p-')) return <p className="card">Batches need a signed-in account (not demo mode).</p>;
  const db = supabase;
  const batch = batches.find((b) => b.id === openId);
  const inBatch = rows.filter((r) => r.batch_id === openId);

  async function saveBatch(ev: FormEvent) {
    ev.preventDefault();
    if (!form) return;
    const payload = { ...form, fees: Number(form.fees), seats: Number(form.seats), start_date: form.start_date || null };
    const before = batches.find((b) => b.id === editId);
    const { error } = editId ? await db.from('batches').update(payload).eq('id', editId) : await db.from('batches').insert(payload);
    if (error) return setMsg(error.message);
    const changed = before && (before.days !== form.days || before.start_time.slice(0, 5) !== form.start_time.slice(0, 5) || before.end_time.slice(0, 5) !== form.end_time.slice(0, 5));
    setForm(null); setEditId(null); setMsg('Batch saved.');
    await load();
    if (changed && window.confirm('Timing changed. Notify students?')) { setSent([]); setQueue('timing_change'); }
  }

  async function enroll(name: string, phone: string, leadId: string | null) {
    const { data, error } = await db.rpc('enroll_student', { p_batch: openId, p_name: name, p_phone: phone, p_lead: leadId });
    if (error) return setMsg(error.message);
    const { data: row } = await db.from('enrollments').select('waitlisted').eq('id', data).maybeSingle();
    setMsg(row?.waitlisted ? `Batch is full. ${name} is on the waitlist.` : `${name} added.`);
    setStudent({ name: '', phone: '' });
    load(); onChanged();
  }

  async function pay(r: Enrollment, method: 'cash' | 'upi') {
    const due = r.fee_total - r.fee_paid;
    const amount = Number(window.prompt(`Amount received by ${method.toUpperCase()} from ${r.students.full_name}`, String(due)));
    if (!(amount > 0 && amount <= due)) return;
    const { data: b } = await db.from('batches').select('institute_id').eq('id', r.batch_id).single();
    const { error } = await db.from('payments').insert({ institute_id: b?.institute_id, enrollment_id: r.id, amount, method, recorded_by: userId });
    setMsg(error ? error.message : 'Payment recorded.');
    load();
  }

  if (!batch) {
    return (
      <div className="stack">
        <div className="row">
          <h1>Batches</h1>
          {manage && <button className="btn-primary" onClick={() => { setForm(blank); setEditId(null); }}>New batch</button>}
        </div>
        {msg && <p className="card">{msg}</p>}
        {form && <BatchForm form={form} setForm={setForm} onSubmit={saveBatch} />}
        {batches.length === 0 && !form && <p className="card">No batches yet.</p>}
        {batches.map((b) => (
          <button key={b.id} className="card row" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => { setOpenId(b.id); setMsg(''); setQueue(null); }}>
            <span><strong>{b.name}</strong><br />{b.course} · {timing(b)}<br />Starts {fmtDate(b.start_date) || 'not set'}</span>
            <span>{manage && `${rows.filter((r) => r.batch_id === b.id && !r.waitlisted).length}/${b.seats} seats · `}{inr(Number(b.fees))} · {b.status}</span>
          </button>
        ))}
      </div>
    );
  }

  const waiting = leads.filter((l) => l.status === 'Converted' && !inBatch.some((r) => r.lead_id === l.id));
  const template = templates.find((t) => t.key === queue);
  return (
    <div className="stack">
      <div className="row">
        <button className="btn" onClick={() => { setOpenId(null); setForm(null); }}>← All batches</button>
        {manage && <button className="btn" onClick={() => { setEditId(batch.id); setForm({ ...blank, ...Object.fromEntries(Object.keys(blank).map((k) => [k, String(batch[k as keyof Batch] ?? '')])) }); }}>Edit batch</button>}
      </div>
      {msg && <p className="card">{msg}</p>}
      {form && <BatchForm form={form} setForm={setForm} onSubmit={saveBatch} />}
      <div className="card">
        <strong>{batch.name}</strong> · {batch.course}<br />{timing(batch)} · {inr(Number(batch.fees))} · {batch.trainer}
        {manage && (
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" onClick={() => { navigator.clipboard.writeText(`${location.origin}/batch/${batch.share_token}`); setMsg('Student/parent link copied.'); }}>Copy parent link</button>
            <label>Send to batch{' '}
              <select value={queue ?? ''} onChange={(e) => { setQueue(e.target.value || null); setSent([]); }}>
                <option value="">Pick a template</option>
                {templates.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}
              </select>
            </label>
          </div>
        )}
      </div>

      {manage && template && inBatch.map((r) => (
        <div key={r.id} className="card row">
          <span style={{ flex: 1 }}><strong>{r.students.full_name}</strong><br />{fillTemplate(template.body, batch, r)}</span>
          <a className="btn-wa" target="_blank" rel="noreferrer" href={waLink(r.students.phone, fillTemplate(template.body, batch, r))}
            onClick={() => { setSent((s) => [...s, r.id]); logClick('whatsapp_click', r.students.full_name, r.lead_id); }}>
            {sent.includes(r.id) ? 'Sent ✓' : 'Send'}
          </a>
        </div>
      ))}

      {manage && (
        <form className="card row" onSubmit={(e) => { e.preventDefault(); enroll(student.name, student.phone, null); }}>
          <input required placeholder="Student name" value={student.name} onChange={(e) => setStudent({ ...student, name: e.target.value })} />
          <input required type="tel" placeholder="Phone" value={student.phone} onChange={(e) => setStudent({ ...student, phone: e.target.value })} />
          <button className="btn">Add student</button>
        </form>
      )}

      {waiting.length > 0 && <strong>Converted enquiries not in this batch</strong>}
      {waiting.map((l) => (
        <div key={l.id} className="card row">
          <span>{titleCase(l.full_name)} · {l.course_interest}</span>
          <button className="btn" onClick={() => enroll(l.full_name, l.phone, l.id)}>Add to batch</button>
        </div>
      ))}

      {manage && <strong>Students and fees</strong>}
      {manage && inBatch.length === 0 && <p className="card">No students yet.</p>}
      {manage && inBatch.map((r) => (
        <div key={r.id} className="card stack">
          <div className="row">
            <strong>{titleCase(r.students.full_name)}{r.waitlisted && ' (waitlist)'}</strong>
            <ContactButtons name={r.students.full_name} phone={r.students.phone} leadId={r.lead_id} />
          </div>
          <div>Total {inr(Number(r.fee_total))} · Paid {inr(Number(r.fee_paid))} · Due {inr(r.fee_total - r.fee_paid)}{r.due_date && ` by ${fmtDate(r.due_date)}`}</div>
          {r.fee_total - r.fee_paid > 0 && !r.waitlisted && (
            <div className="row" style={{ justifyContent: 'flex-start' }}>
              <button className="btn" onClick={() => pay(r, 'cash')}>Mark paid (cash)</button>
              <button className="btn" onClick={() => pay(r, 'upi')}>Mark paid (UPI)</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function BatchForm({ form, setForm, onSubmit }: { form: typeof blank; setForm: (f: typeof blank | null) => void; onSubmit: (e: FormEvent) => void }) {
  const fields: [keyof typeof blank, string, string][] = [['name', 'Batch name', 'text'], ['course', 'Course', 'text'], ['days', 'Days', 'text'],
    ['start_time', 'Start time', 'time'], ['end_time', 'End time', 'time'], ['fees', 'Fees (₹)', 'number'], ['trainer', 'Trainer', 'text'],
    ['start_date', 'Start date', 'date'], ['seats', 'Seats', 'number']];
  return (
    <form className="card stack" onSubmit={onSubmit}>
      {fields.map(([k, label, type]) => (
        <label key={k} className="stack">{label}
          <input type={type} min={type === 'number' ? 0 : undefined} required={!['trainer', 'start_date'].includes(k)} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
        </label>
      ))}
      <label className="stack">Status
        <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option>open</option><option>running</option><option>closed</option>
        </select>
      </label>
      <div className="row"><button className="btn-primary">Save batch</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancel</button></div>
    </form>
  );
}
