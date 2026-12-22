import { MessageCircle, Phone } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { cleanPhone } from '../../lib/format';

export const waLink = (phone: string, text: string) => `https://wa.me/${cleanPhone(phone)}?text=${encodeURIComponent(text)}`;

export async function logClick(kind: 'whatsapp_click' | 'call_click', name: string, leadId?: string | null) {
  if (!supabase) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.from('activities').insert({
    lead_id: leadId ?? null, actor_id: user.id, activity_type: kind,
    description: `${kind === 'call_click' ? 'Call' : 'WhatsApp'} opened for ${name}`,
  });
  if (error) console.warn('Could not log click:', error.message);
}

export function ContactButtons({ name, phone, leadId, text = `Hi ${name}, ` }: { name: string; phone: string; leadId?: string | null; text?: string }) {
  return (
    <span style={{ display: 'inline-flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
      <a className="btn-wa" href={waLink(phone, text)} target="_blank" rel="noreferrer" onClick={() => logClick('whatsapp_click', name, leadId)}>
        <MessageCircle size={14} /> WhatsApp
      </a>
      <a className="btn-call" href={`tel:+${cleanPhone(phone)}`} onClick={() => logClick('call_click', name, leadId)}>
        <Phone size={14} /> Call
      </a>
    </span>
  );
}
