import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { Lead } from '../../types';
import { inr } from '../../lib/format';

type Fee = { course: string; fees: number };
type Paid = { fee_total: number; fee_paid: number; waitlisted: boolean };

export function RevenueCard({ leads, estimates }: { leads: Lead[]; estimates: Record<string, number> }) {
  const { user } = useAuth();
  const [fees, setFees] = useState<Fee[]>([]);
  const [rows, setRows] = useState<Paid[]>([]);
  useEffect(() => {
    if (!supabase || !user) return;
    supabase.from('batches').select('course,fees').then(({ data }) => setFees((data as Fee[]) ?? []));
    supabase.from('enrollments').select('fee_total,fee_paid,waitlisted').then(({ data }) => setRows((data as Paid[]) ?? []));
  }, [user]);

  // Live: the fee of a real batch for that course. Demo: sample estimates.
  const feeFor = (course: string) =>
    user ? Number(fees.find((f) => f.course.toLowerCase() === course.toLowerCase())?.fees ?? 0) : estimates[course] ?? 0;
  const sum = (list: Lead[]) => list.reduce((s, l) => s + feeFor(l.course_interest), 0);
  const enrolled = rows.filter((r) => !r.waitlisted);
  const realised = user ? enrolled.reduce((s, r) => s + Number(r.fee_paid), 0) : sum(leads.filter((l) => l.status === 'Converted'));
  const due = enrolled.reduce((s, r) => s + Number(r.fee_total) - Number(r.fee_paid), 0);
  const pipeline = sum(leads.filter((l) => l.status !== 'Converted' && l.status !== 'Lost'));
  const lost = sum(leads.filter((l) => l.status === 'Lost'));

  const items: [string, number][] = [['Fees realised', realised], ['Fees due', due], ['In-pipeline value', pipeline], ['Revenue lost', lost]];
  return (
    <div className="card">
      <div className="row">
        {items.map(([label, value]) => (
          <div key={label}><strong style={{ fontSize: '1.3rem' }}>{inr(value)}</strong><br /><small>{label}</small></div>
        ))}
      </div>
      <small>Pipeline and lost values use the batch fee for each course. Courses with no batch count as ₹0.</small>
    </div>
  );
}
