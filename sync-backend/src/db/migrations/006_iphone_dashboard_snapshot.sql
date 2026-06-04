CREATE TABLE IF NOT EXISTS iphone_dashboard_snapshots (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  source text NOT NULL CHECK (source = 'iphone_dashboard'),
  schema_version integer NOT NULL CHECK (schema_version = 1),
  captured_at timestamptz NOT NULL,
  device_id text CHECK (device_id IS NULL OR length(device_id) <= 120),
  counts jsonb NOT NULL,
  updated_at timestamptz NOT NULL,
  updated_by_actor_id text NOT NULL
);
