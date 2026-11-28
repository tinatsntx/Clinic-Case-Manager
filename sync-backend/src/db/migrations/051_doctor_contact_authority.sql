-- Expand the contact row while keeping the legacy API's report columns usable.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.doctor_contacts
  ADD COLUMN IF NOT EXISTS practice text CHECK (length(practice) <= 120),
  ADD COLUMN IF NOT EXISTS phone text CHECK (length(phone) <= 40),
  ADD COLUMN IF NOT EXISTS email text CHECK (length(email) <= 200),
  ADD COLUMN IF NOT EXISTS email_cc_tail text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS sync_xid xid8;

ALTER TABLE public.doctor_contacts ALTER COLUMN sync_xid SET DEFAULT pg_current_xact_id();

UPDATE public.doctor_contacts SET email = email_to
WHERE email IS NULL AND email_to <> '';

CREATE INDEX IF NOT EXISTS doctor_contacts_sync_feed_idx
  ON public.doctor_contacts ((COALESCE(sync_xid, '0'::xid8)), stable_id);

CREATE OR REPLACE FUNCTION public.stamp_doctor_contact_sync_xid()
RETURNS trigger
LANGUAGE plpgsql
AS $stamp$
BEGIN
  -- Legacy and rollback binaries write the scalar columns. Keep one effective
  -- primary CC and preserve the remaining entries even when the primary clears.
  NEW.email := NULLIF(NEW.email_to, '');
  IF TG_OP = 'UPDATE' THEN
    IF OLD.email_cc IS NOT NULL AND NEW.email_cc IS NULL AND cardinality(NEW.email_cc_tail) > 0 THEN
      NEW.email_cc := NEW.email_cc_tail[1];
      NEW.email_cc_tail := NEW.email_cc_tail[2:];
    END IF;
    NEW.sync_xid := pg_current_xact_id();
  END IF;
  RETURN NEW;
END;
$stamp$;

DROP TRIGGER IF EXISTS doctor_contacts_stamp_sync_xid ON public.doctor_contacts;
CREATE TRIGGER doctor_contacts_stamp_sync_xid
BEFORE INSERT OR UPDATE ON public.doctor_contacts
FOR EACH ROW EXECUTE FUNCTION public.stamp_doctor_contact_sync_xid();
