-- Keep UPDATEs from rollback API releases visible to phones holding v3 cursors.
-- Rows already on disk keep their existing feed positions.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.stamp_cdl_case_sync_xid()
RETURNS trigger
LANGUAGE plpgsql
AS $stamp$
BEGIN
  NEW.sync_xid := pg_current_xact_id();
  RETURN NEW;
END;
$stamp$;

DROP TRIGGER IF EXISTS cdl_cases_stamp_sync_xid ON public.cdl_cases;
CREATE TRIGGER cdl_cases_stamp_sync_xid
BEFORE UPDATE ON public.cdl_cases
FOR EACH ROW EXECUTE FUNCTION public.stamp_cdl_case_sync_xid();
