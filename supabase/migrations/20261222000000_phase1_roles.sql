-- PHASE 1: Admin / Founder / Counsellor roles, invite-only access, audit trail.
-- Run once in the Supabase SQL Editor, after the initial schema.
BEGIN;

-- Profiles: new role set, email and active flag
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
UPDATE public.profiles SET role = 'founder' WHERE role = 'manager';
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin','founder','counsellor'));
UPDATE public.profiles p SET email = u.email FROM auth.users u WHERE u.id = p.id;

-- Invitations (written only by the admin-users function, using the service role)
CREATE TABLE IF NOT EXISTS public.invites (
  email TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','founder','counsellor')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;  -- no policies: no browser access

-- A sign-up without an invite gets an INACTIVE profile and can see nothing
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.invites%ROWTYPE;
BEGIN
  SELECT * INTO inv FROM public.invites WHERE email = lower(NEW.email);
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (NEW.id, NEW.email,
          COALESCE(inv.full_name, split_part(NEW.email,'@',1)),
          COALESCE(inv.role, 'counsellor'),
          inv.email IS NOT NULL)
  ON CONFLICT (id) DO NOTHING;
  DELETE FROM public.invites WHERE email = lower(NEW.email);
  RETURN NEW;
END $$;

-- Returns NULL for signed-out, unknown or deactivated users
CREATE OR REPLACE FUNCTION public.get_current_user_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active
$$;

CREATE OR REPLACE FUNCTION public.can_access_lead(p_lead UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.leads l WHERE l.id = p_lead AND (
    public.get_current_user_role() IN ('admin','founder')
    OR (public.get_current_user_role() = 'counsellor' AND l.assigned_to = auth.uid())))
$$;

-- Drop every old policy (including any added by hand), since policies are OR-ed together
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname='public'
           AND tablename IN ('profiles','leads','follow_ups','activities') LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- PROFILES: only an Admin can change them
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.get_current_user_role() IS NOT NULL);
CREATE POLICY profiles_update_admin ON public.profiles FOR UPDATE TO authenticated
  USING (public.get_current_user_role() = 'admin')
  WITH CHECK (public.get_current_user_role() = 'admin');

-- Never leave the CRM without an active Admin
CREATE OR REPLACE FUNCTION public.keep_one_admin() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.role = 'admin' AND OLD.is_active
     AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NOT NEW.is_active)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE role='admin' AND is_active AND id <> OLD.id)
  THEN RAISE EXCEPTION 'At least one active Admin is required'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS trigger_keep_one_admin ON public.profiles;
CREATE TRIGGER trigger_keep_one_admin BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.keep_one_admin();

-- LEADS
CREATE POLICY leads_select ON public.leads FOR SELECT TO authenticated
  USING (public.get_current_user_role() IN ('admin','founder')
         OR (public.get_current_user_role() = 'counsellor' AND assigned_to = auth.uid()));
CREATE POLICY leads_insert ON public.leads FOR INSERT TO authenticated
  WITH CHECK (public.get_current_user_role() IN ('admin','founder')
         OR (public.get_current_user_role() = 'counsellor' AND assigned_to = auth.uid()));
CREATE POLICY leads_update ON public.leads FOR UPDATE TO authenticated
  USING (public.get_current_user_role() IN ('admin','founder')
         OR (public.get_current_user_role() = 'counsellor' AND assigned_to = auth.uid()))
  WITH CHECK (public.get_current_user_role() IN ('admin','founder')
         OR (public.get_current_user_role() = 'counsellor' AND assigned_to = auth.uid()));
CREATE POLICY leads_delete ON public.leads FOR DELETE TO authenticated
  USING (public.get_current_user_role() = 'admin');

-- FOLLOW-UPS and ACTIVITIES follow the parent lead
CREATE POLICY follow_ups_select ON public.follow_ups FOR SELECT TO authenticated
  USING (public.can_access_lead(lead_id));
CREATE POLICY follow_ups_insert ON public.follow_ups FOR INSERT TO authenticated
  WITH CHECK (public.can_access_lead(lead_id));
CREATE POLICY follow_ups_update ON public.follow_ups FOR UPDATE TO authenticated
  USING (public.can_access_lead(lead_id)) WITH CHECK (public.can_access_lead(lead_id));
CREATE POLICY follow_ups_delete ON public.follow_ups FOR DELETE TO authenticated
  USING (public.get_current_user_role() = 'admin');
CREATE POLICY activities_select ON public.activities FOR SELECT TO authenticated
  USING (public.can_access_lead(lead_id));
CREATE POLICY activities_insert ON public.activities FOR INSERT TO authenticated
  WITH CHECK (public.can_access_lead(lead_id) AND actor_id = auth.uid());

-- AUDIT TRAIL (Admin read only; written only by triggers and the server function)
CREATE TABLE IF NOT EXISTS public.audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_admin_read ON public.audit_log;
CREATE POLICY audit_admin_read ON public.audit_log FOR SELECT TO authenticated
  USING (public.get_current_user_role() = 'admin');

CREATE OR REPLACE FUNCTION public.write_audit() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_log (actor_id, action, table_name, record_id, details)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME, COALESCE(NEW.id, OLD.id)::text,
    CASE TG_OP WHEN 'DELETE' THEN jsonb_build_object('old', to_jsonb(OLD))
               WHEN 'INSERT' THEN jsonb_build_object('new', to_jsonb(NEW))
               ELSE jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW)) END);
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS audit_profiles ON public.profiles;
CREATE TRIGGER audit_profiles AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.write_audit();
DROP TRIGGER IF EXISTS audit_leads ON public.leads;
CREATE TRIGGER audit_leads AFTER UPDATE OR DELETE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.write_audit();

COMMIT;
