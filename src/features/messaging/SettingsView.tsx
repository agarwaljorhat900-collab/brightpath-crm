import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import type { Template } from '../batches/types';
import type { Institute } from '../../lib/institute';

export function SettingsView({ institute, onSaved }: { institute: Institute | null; onSaved: () => void }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [inst, setInst] = useState(institute);
  const [msg, setMsg] = useState('');
  useEffect(() => { setInst(institute); }, [institute]);
  useEffect(() => { supabase?.from('templates').select('key,title,body').order('title').then(({ data }) => setTemplates((data as Template[]) ?? [])); }, []);
  if (!supabase || !inst) return <p className="card">Settings need a signed-in Admin or Founder.</p>;
  const db = supabase;

  async function saveInstitute() {
    const { id, ...rest } = inst!;
    const { error } = await db.from('institutes').update(rest).eq('id', id);
    setMsg(error ? error.message : 'Saved.');
    onSaved();
  }
  async function saveTemplate(t: Template) {
    const { error } = await db.from('templates').update({ body: t.body }).eq('key', t.key);
    setMsg(error ? error.message : `${t.title} saved.`);
  }

  return (
    <div className="stack">
      <h1>Settings and templates</h1>
      {msg && <p className="card">{msg}</p>}
      <div className="card stack">
        <label className="stack">Institute name<input value={inst.name} onChange={(e) => setInst({ ...inst, name: e.target.value })} /></label>
        <label className="stack">Logo image link<input value={inst.logo_url ?? ''} onChange={(e) => setInst({ ...inst, logo_url: e.target.value })} /></label>
        <label className="stack">Contact number<input type="tel" value={inst.phone ?? ''} onChange={(e) => setInst({ ...inst, phone: e.target.value })} /></label>
        <label className="stack">Chatbot greeting<textarea value={inst.greeting} onChange={(e) => setInst({ ...inst, greeting: e.target.value })} /></label>
        <label><input type="checkbox" checked={inst.chat_enabled} onChange={(e) => setInst({ ...inst, chat_enabled: e.target.checked })} /> Chatbot on</label>
        <button className="btn-primary" onClick={saveInstitute}>Save settings</button>
        <p>Public enquiry page: <a href={`/enquire/${inst.slug}`} target="_blank" rel="noreferrer">{location.origin}/enquire/{inst.slug}</a></p>
      </div>
      <p>Variables: {'{name} {course} {batch} {timing} {fees} {due_date}'}</p>
      {templates.map((t, i) => (
        <div key={t.key} className="card stack">
          <strong>{t.title}</strong>
          <textarea rows={3} value={t.body} onChange={(e) => setTemplates(templates.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
          <button className="btn" onClick={() => saveTemplate(t)}>Save</button>
        </div>
      ))}
    </div>
  );
}
