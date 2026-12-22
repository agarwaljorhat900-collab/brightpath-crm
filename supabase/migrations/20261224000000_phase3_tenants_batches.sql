BEGIN;
-- Workspaces (one per institute) ------------------------------------------------
CREATE TABLE public.institutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  phone TEXT,
  greeting TEXT NOT NULL DEFAULT 'Hello! Ask me about our batches, timings and fees.',
  chat_enabled BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO public.institutes (name, slug) VALUES ('BrightPath Academy', 'brightpath');

ALTER TABLE public.profiles ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
ALTER TABLE public.invites ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
UPDATE public.profiles SET institute_id = (SELECT id FROM public.institutes LIMIT 1);

CREATE FUNCTION public.my_institute() RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT institute_id FROM public.profiles WHERE id = auth.uid() AND is_active
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.invites%ROWTYPE;
BEGIN
  SELECT * INTO inv FROM public.invites WHERE email = lower(NEW.email);
  INSERT INTO public.profiles (id, email, full_name, role, is_active, institute_id)
  VALUES (NEW.id, lower(NEW.email), COALESCE(inv.full_name, split_part(NEW.email,'@',1)),
          COALESCE(inv.role, 'counsellor'), inv.institute_id IS NOT NULL, inv.institute_id)
  ON CONFLICT (id) DO NOTHING;
  DELETE FROM public.invites WHERE email = lower(NEW.email);
  RETURN NEW;
END $$;
UPDATE public.profiles SET email = lower(email);

-- Each institute keeps at least one active Admin
CREATE OR REPLACE FUNCTION public.keep_one_admin() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.role = 'admin' AND OLD.is_active
     AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NOT NEW.is_active)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE role='admin' AND is_active AND id <> OLD.id AND institute_id = OLD.institute_id)
  THEN RAISE EXCEPTION 'At least one active Admin is required'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

-- Batches, students, enrolments, payments -----------------------------------------
CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL DEFAULT public.my_institute() REFERENCES public.institutes(id),
  name TEXT NOT NULL, course TEXT NOT NULL, days TEXT NOT NULL,
  start_time TIME NOT NULL, end_time TIME NOT NULL,
  fees NUMERIC(10,2) NOT NULL CHECK (fees >= 0),
  trainer TEXT, start_date DATE, seats INT NOT NULL CHECK (seats > 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','running','closed')),
  share_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id),
  full_name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT,
  UNIQUE (institute_id, phone)
);
CREATE TABLE public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  fee_total NUMERIC(10,2) NOT NULL, fee_paid NUMERIC(10,2) NOT NULL DEFAULT 0, due_date DATE,
  waitlisted BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (batch_id, student_id)
);
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','upi','gateway')),
  gateway_ref TEXT UNIQUE, recorded_by UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indian mobile numbers: digits only, no leading 0, 91 added to 10 digits
CREATE FUNCTION public.clean_phone(p TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(d) = 10 THEN '91' || d ELSE d END
  FROM (SELECT regexp_replace(regexp_replace(p, '\D', '', 'g'), '^0+', '') AS d) x
$$;

-- One shared admission routine (app, manual payment and gateway). Internal only.
CREATE FUNCTION public.admit(p_batch UUID, p_name TEXT, p_phone TEXT, p_lead UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b batches%ROWTYPE; s UUID; e UUID; full_up BOOLEAN;
BEGIN
  SELECT * INTO b FROM batches WHERE id = p_batch FOR UPDATE; -- seat lock
  IF NOT FOUND THEN RAISE EXCEPTION 'Batch not found'; END IF;
  IF length(clean_phone(p_phone)) < 11 THEN RAISE EXCEPTION 'Enter a valid phone number'; END IF;
  INSERT INTO students (institute_id, full_name, phone) VALUES (b.institute_id, trim(p_name), clean_phone(p_phone))
    ON CONFLICT (institute_id, phone) DO UPDATE SET phone = EXCLUDED.phone RETURNING id INTO s;
  SELECT id INTO e FROM enrollments WHERE batch_id = b.id AND student_id = s;
  IF e IS NULL THEN
    full_up := (SELECT count(*) FROM enrollments WHERE batch_id = b.id AND NOT waitlisted) >= b.seats;
    INSERT INTO enrollments (institute_id, batch_id, student_id, lead_id, fee_total, due_date, waitlisted)
    VALUES (b.institute_id, b.id, s, p_lead, b.fees, current_date + 7, full_up) RETURNING id INTO e;
  END IF;
  IF p_lead IS NOT NULL THEN
    UPDATE leads SET status = 'Converted', lost_reason = NULL WHERE id = p_lead AND institute_id = b.institute_id;
  END IF;
  RETURN e;
END $$;

CREATE FUNCTION public.enroll_student(p_batch UUID, p_name TEXT, p_phone TEXT, p_lead UUID DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM batches WHERE id = p_batch AND institute_id = my_institute()) THEN
    RAISE EXCEPTION 'Not allowed'; END IF;
  IF get_current_user_role() NOT IN ('admin','founder') AND (p_lead IS NULL OR NOT can_access_lead(p_lead)) THEN
    RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_lead IS NOT NULL AND NOT EXISTS (SELECT 1 FROM leads WHERE id = p_lead AND institute_id = my_institute()) THEN
    RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN admit(p_batch, p_name, p_phone, p_lead);
END $$;

CREATE FUNCTION public.apply_payment() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE enrollments SET fee_paid = fee_paid + NEW.amount WHERE id = NEW.enrollment_id AND institute_id = NEW.institute_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Enrolment not found'; END IF;
  INSERT INTO audit_log (actor_id, action, table_name, record_id, details, institute_id)
  VALUES (NEW.recorded_by, 'PAYMENT', 'payments', NEW.id::text, jsonb_build_object('amount', NEW.amount, 'method', NEW.method), NEW.institute_id);
  RETURN NEW;
END $$;

-- Institute on every row, and a wall between institutes ---------------------------
ALTER TABLE public.leads ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
ALTER TABLE public.follow_ups ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
ALTER TABLE public.activities ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
ALTER TABLE public.audit_log ADD COLUMN institute_id UUID REFERENCES public.institutes(id);
ALTER TABLE public.leads DISABLE TRIGGER USER; ALTER TABLE public.profiles DISABLE TRIGGER USER;
UPDATE public.leads SET institute_id = (SELECT id FROM public.institutes LIMIT 1);
UPDATE public.follow_ups SET institute_id = (SELECT id FROM public.institutes LIMIT 1);
UPDATE public.activities SET institute_id = (SELECT id FROM public.institutes LIMIT 1);
UPDATE public.audit_log SET institute_id = (SELECT id FROM public.institutes LIMIT 1);
ALTER TABLE public.leads ENABLE TRIGGER USER; ALTER TABLE public.profiles ENABLE TRIGGER USER;
ALTER TABLE public.leads ALTER COLUMN institute_id SET DEFAULT public.my_institute(), ALTER COLUMN institute_id SET NOT NULL;
ALTER TABLE public.audit_log ALTER COLUMN institute_id SET DEFAULT public.my_institute();

-- Child rows take the institute of their lead, so it cannot be forged
CREATE FUNCTION public.inherit_institute() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.lead_id IS NOT NULL THEN SELECT institute_id INTO NEW.institute_id FROM leads WHERE id = NEW.lead_id;
  ELSE NEW.institute_id := my_institute(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER inherit_institute BEFORE INSERT OR UPDATE ON public.follow_ups FOR EACH ROW EXECUTE FUNCTION public.inherit_institute();
CREATE TRIGGER inherit_institute BEFORE INSERT OR UPDATE ON public.activities FOR EACH ROW EXECUTE FUNCTION public.inherit_institute();
CREATE TRIGGER apply_payment AFTER INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.apply_payment();

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['leads','follow_ups','activities','audit_log','batches','students','enrollments','payments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY same_institute ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (institute_id = public.my_institute()) WITH CHECK (institute_id = public.my_institute())', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['students','enrollments','payments'] LOOP
    EXECUTE format('CREATE POLICY staff_read ON public.%I FOR SELECT TO authenticated USING (public.get_current_user_role() IN (''admin'',''founder''))', t);
    EXECUTE format('CREATE POLICY admin_delete ON public.%I FOR DELETE TO authenticated USING (public.get_current_user_role() = ''admin'')', t);
  END LOOP;
END $$;
CREATE POLICY same_institute ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
  USING (id = auth.uid() OR institute_id = public.my_institute()) WITH CHECK (institute_id = public.my_institute());
CREATE POLICY students_edit ON public.students FOR UPDATE TO authenticated USING (public.get_current_user_role() IN ('admin','founder'));
CREATE POLICY enrollments_edit ON public.enrollments FOR UPDATE TO authenticated USING (public.get_current_user_role() IN ('admin','founder'));
CREATE POLICY payments_add ON public.payments FOR INSERT TO authenticated
  WITH CHECK (public.get_current_user_role() IN ('admin','founder') AND recorded_by = auth.uid() AND method IN ('cash','upi'));
CREATE POLICY batches_read ON public.batches FOR SELECT TO authenticated USING (public.get_current_user_role() IS NOT NULL);
CREATE POLICY batches_add ON public.batches FOR INSERT TO authenticated WITH CHECK (public.get_current_user_role() IN ('admin','founder'));
CREATE POLICY batches_edit ON public.batches FOR UPDATE TO authenticated USING (public.get_current_user_role() IN ('admin','founder'));
CREATE POLICY batches_delete ON public.batches FOR DELETE TO authenticated USING (public.get_current_user_role() = 'admin');

ALTER TABLE public.institutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY institute_read ON public.institutes FOR SELECT TO authenticated USING (id = public.my_institute());
CREATE POLICY institute_edit ON public.institutes FOR UPDATE TO authenticated
  USING (id = public.my_institute() AND public.get_current_user_role() IN ('admin','founder'));

REVOKE EXECUTE ON FUNCTION public.admit(UUID,TEXT,TEXT,UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enroll_student(UUID,TEXT,TEXT,UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enroll_student(UUID,TEXT,TEXT,UUID) TO authenticated;
COMMIT;

-- To add another institute later (SQL Editor):
--   INSERT INTO institutes (name, slug) VALUES ('New Coaching', 'new-coaching');
--   INSERT INTO invites (email, full_name, role, institute_id)
--     SELECT 'owner@example.com', 'Owner', 'admin', id FROM institutes WHERE slug = 'new-coaching';
--   then invite that email from Supabase -> Authentication -> Users.
