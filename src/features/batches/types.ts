import { fmtDate, fmtTime, inr } from '../../lib/format';

export type Batch = { id: string; name: string; course: string; days: string; start_time: string; end_time: string;
  fees: number; trainer: string | null; start_date: string | null; seats: number; status: string; share_token: string };
export type Enrollment = { id: string; batch_id: string; lead_id: string | null; fee_total: number; fee_paid: number;
  due_date: string | null; waitlisted: boolean; students: { full_name: string; phone: string } };
export type Template = { key: string; title: string; body: string };

export const timing = (b: Batch) => `${b.days}, ${fmtTime(b.start_time)} to ${fmtTime(b.end_time)}`;

export function fillTemplate(body: string, b: Batch, e: Enrollment) {
  const due = e.fee_total - e.fee_paid;
  const values: Record<string, string> = { name: e.students.full_name, course: b.course, batch: b.name, timing: timing(b),
    fees: inr(due > 0 ? due : Number(b.fees)), due_date: fmtDate(e.due_date) };
  return body.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
}
