BEGIN;
ALTER TABLE public.leads ADD COLUMN consent_at TIMESTAMPTZ;

-- Public data only. No students, leads or staff are ever returned.
CREATE FUNCTION public.public_institute(p_slug TEXT) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('name', i.name, 'slug', i.slug, 'logo_url', i.logo_url, 'phone', i.phone, 'greeting', i.greeting,
    'chat_enabled', i.chat_enabled,
    'batches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'course', b.course, 'days', b.days,
        'start_time', b.start_time, 'end_time', b.end_time, 'fees', b.fees, 'start_date', b.start_date,
        'seats_left', greatest(b.seats - (SELECT count(*) FROM enrollments e WHERE e.batch_id = b.id AND NOT e.waitlisted), 0)) ORDER BY b.start_date)
      FROM batches b WHERE b.institute_id = i.id AND b.status <> 'closed'), '[]'::jsonb))
  FROM institutes i WHERE i.slug = p_slug
$$;
CREATE FUNCTION public.public_batch(p_token UUID) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public_institute(i.slug) || jsonb_build_object('batch_id', b.id)
  FROM batches b JOIN institutes i ON i.id = b.institute_id WHERE b.share_token = p_token
$$;

-- Creates an enquiry, or reuses the one with the same phone number
CREATE FUNCTION public.submit_enquiry(p_slug TEXT, p_name TEXT, p_phone TEXT, p_course TEXT, p_consent BOOLEAN, p_source TEXT DEFAULT 'Website Form')
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inst UUID; l UUID; ph TEXT := clean_phone(p_phone);
BEGIN
  IF p_consent IS NOT TRUE THEN RAISE EXCEPTION 'Consent is required'; END IF;
  IF length(ph) <> 12 OR length(trim(p_name)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Enter your name and a 10-digit mobile number'; END IF;
  SELECT id INTO inst FROM institutes WHERE slug = p_slug;
  IF inst IS NULL THEN RAISE EXCEPTION 'Unknown institute'; END IF;
  SELECT id INTO l FROM leads WHERE institute_id = inst AND clean_phone(phone) = ph ORDER BY created_at DESC LIMIT 1;
  IF l IS NOT NULL THEN RETURN l; END IF;
  IF (SELECT count(*) FROM leads WHERE institute_id = inst AND consent_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'Too many enquiries just now. Please call us.'; END IF;
  INSERT INTO leads (institute_id, full_name, phone, course_interest, source, status, consent_at)
  VALUES (inst, trim(p_name), ph, left(COALESCE(NULLIF(trim(p_course),''),'Not sure'), 100),
          CASE WHEN p_source = 'Chatbot' THEN 'Chatbot' ELSE 'Website Form' END, 'New', now()) RETURNING id INTO l;
  RETURN l;
END $$;
GRANT EXECUTE ON FUNCTION public.public_institute(TEXT), public.public_batch(UUID),
  public.submit_enquiry(TEXT,TEXT,TEXT,TEXT,BOOLEAN,TEXT) TO anon, authenticated;

-- Chat: logs and per-IP rate limit (server only)
CREATE TABLE public.chat_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id UUID NOT NULL REFERENCES public.institutes(id),
  session_id UUID NOT NULL, lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  question TEXT NOT NULL, answer TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.chat_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_logs_read ON public.chat_logs FOR SELECT TO authenticated
  USING (institute_id = public.my_institute() AND public.get_current_user_role() IN ('admin','founder'));
CREATE TABLE public.chat_hits (ip TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE public.chat_hits ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.chat_allowed(p_ip TEXT) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_ip));
  DELETE FROM chat_hits WHERE at < now() - interval '10 minutes';
  IF (SELECT count(*) FROM chat_hits WHERE ip = p_ip) >= 20 THEN RETURN false; END IF;
  INSERT INTO chat_hits (ip) VALUES (p_ip); RETURN true;
END $$;

-- Gateway orders; fulfilment happens only from the signed webhook
CREATE TABLE public.pay_orders (
  order_id TEXT PRIMARY KEY, batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  amount NUMERIC(10,2) NOT NULL, status TEXT NOT NULL DEFAULT 'created'
);
ALTER TABLE public.pay_orders ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.fulfil_order(p_order TEXT, p_payment TEXT, p_paise BIGINT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o pay_orders%ROWTYPE; l leads%ROWTYPE; e enrollments%ROWTYPE; eid UUID;
BEGIN
  SELECT * INTO o FROM pay_orders WHERE order_id = p_order FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF o.status <> 'created' THEN RETURN o.status; END IF; -- repeated webhook
  IF p_paise <> round(o.amount * 100) THEN RETURN 'amount_mismatch'; END IF;
  SELECT * INTO l FROM leads WHERE id = o.lead_id;
  eid := admit(o.batch_id, l.full_name, l.phone, l.id);
  SELECT * INTO e FROM enrollments WHERE id = eid;
  INSERT INTO payments (institute_id, enrollment_id, amount, method, gateway_ref) VALUES (e.institute_id, e.id, o.amount, 'gateway', p_payment);
  UPDATE pay_orders SET status = CASE WHEN e.waitlisted THEN 'paid_waitlisted' ELSE 'paid' END WHERE order_id = p_order RETURNING status INTO o.status;
  INSERT INTO activities (lead_id, activity_type, description) VALUES (l.id, 'status_changed',
    CASE WHEN e.waitlisted THEN 'Paid online but batch filled up: waitlisted, arrange seat or refund' ELSE 'Paid online and admitted to batch' END);
  RETURN o.status;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_allowed(TEXT), public.fulfil_order(TEXT,TEXT,BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_allowed(TEXT), public.fulfil_order(TEXT,TEXT,BIGINT) TO service_role;
COMMIT;
