const IST = 'Asia/Kolkata';
export const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('en-GB', { timeZone: IST, day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
export const fmtDateTime = (v?: string | null) =>
  v ? `${fmtDate(v)}, ${new Date(v).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' })}` : '';
export const fmtTime = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const titleCase = (s: string) => s.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const cleanPhone = (p: string) => {
  const d = p.replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
};
