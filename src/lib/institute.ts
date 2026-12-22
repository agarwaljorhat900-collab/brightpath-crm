import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

export type Institute = { id: string; name: string; slug: string; logo_url: string | null; phone: string | null; greeting: string; chat_enabled: boolean };

export function useInstitute(userId?: string) {
  const [institute, setInstitute] = useState<Institute | null>(null);
  const reload = useCallback(async () => {
    if (!supabase || !userId) return setInstitute(null);
    const { data } = await supabase.from('institutes').select('*').maybeSingle();
    setInstitute(data as Institute | null);
  }, [userId]);
  useEffect(() => { reload(); }, [reload]);
  return { institute, reload };
}
