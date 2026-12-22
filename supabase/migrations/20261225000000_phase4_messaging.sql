BEGIN;
CREATE TABLE public.templates (
  institute_id UUID NOT NULL DEFAULT public.my_institute() REFERENCES public.institutes(id),
  key TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (institute_id, key)
);
CREATE FUNCTION public.seed_templates() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO templates (institute_id, key, title, body) VALUES
  (NEW.id,'enquiry','Enquiry reply','Hi {name}, thank you for your enquiry about {course}. When can we call you?'),
  (NEW.id,'timings','Batch timings','Hi {name}, {batch} ({course}) runs {timing}.'),
  (NEW.id,'fees','Fees details','Hi {name}, the fee for {course} is {fees}.'),
  (NEW.id,'fee_reminder','Fee reminder','Hi {name}, a gentle reminder: {fees} is due by {due_date}.'),
  (NEW.id,'demo','Demo class reminder','Hi {name}, your demo class for {course} is coming up: {timing}.'),
  (NEW.id,'timing_change','Timing change','Hi {name}, the timing of {batch} has changed to {timing}.')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER seed_templates AFTER INSERT ON public.institutes FOR EACH ROW EXECUTE FUNCTION public.seed_templates();
UPDATE public.institutes SET name = name; -- no-op
INSERT INTO public.templates (institute_id, key, title, body)
SELECT i.id, v.* FROM public.institutes i, (VALUES
  ('enquiry','Enquiry reply','Hi {name}, thank you for your enquiry about {course}. When can we call you?'),
  ('timings','Batch timings','Hi {name}, {batch} ({course}) runs {timing}.'),
  ('fees','Fees details','Hi {name}, the fee for {course} is {fees}.'),
  ('fee_reminder','Fee reminder','Hi {name}, a gentle reminder: {fees} is due by {due_date}.'),
  ('demo','Demo class reminder','Hi {name}, your demo class for {course} is coming up: {timing}.'),
  ('timing_change','Timing change','Hi {name}, the timing of {batch} has changed to {timing}.')) v
ON CONFLICT DO NOTHING;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY templates_read ON public.templates FOR SELECT TO authenticated USING (institute_id = public.my_institute());
CREATE POLICY templates_edit ON public.templates FOR UPDATE TO authenticated
  USING (institute_id = public.my_institute() AND public.get_current_user_role() IN ('admin','founder'))
  WITH CHECK (institute_id = public.my_institute());

-- Clicks on students (no enquiry) are logged too
ALTER TABLE public.activities ALTER COLUMN lead_id DROP NOT NULL;
CREATE POLICY activities_general_read ON public.activities FOR SELECT TO authenticated
  USING (lead_id IS NULL AND (actor_id = auth.uid() OR public.get_current_user_role() IN ('admin','founder')));
CREATE POLICY activities_general_add ON public.activities FOR INSERT TO authenticated
  WITH CHECK (lead_id IS NULL AND actor_id = auth.uid() AND public.get_current_user_role() IS NOT NULL);
COMMIT;
