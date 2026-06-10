-- Amendment to 009_doctor_contacts: add the doctor display-name join key.
-- Provider display names already sync on every CDL case row (provider_name),
-- so this column adds no new exposure class; it lets the web join a synced
-- contact to a provider for mailto To: prefill. Tables are empty everywhere
-- (DOCTOR_CONTACT_SYNC_ENABLED defaults false), so the NOT NULL default is a
-- no-op backfill.
ALTER TABLE doctor_contacts
  ADD COLUMN IF NOT EXISTS doctor_display_name text NOT NULL DEFAULT ''
  CHECK (length(doctor_display_name) <= 160);

CREATE INDEX IF NOT EXISTS doctor_contacts_display_name_idx ON doctor_contacts (doctor_display_name);
