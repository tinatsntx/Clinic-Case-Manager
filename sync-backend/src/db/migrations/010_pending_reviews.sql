CREATE TABLE IF NOT EXISTS pending_reviews (
  device_id text NOT NULL CHECK (length(device_id) BETWEEN 1 AND 160),
  stable_id uuid NOT NULL,
  conflicting_fields text[] NOT NULL DEFAULT '{}',
  server_sync_version integer CHECK (server_sync_version IS NULL OR server_sync_version BETWEEN 0 AND 2147483647),
  client_base_sync_version integer CHECK (client_base_sync_version IS NULL OR client_base_sync_version BETWEEN 0 AND 2147483647),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  detected_at timestamptz,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (device_id, stable_id)
);

CREATE INDEX IF NOT EXISTS pending_reviews_device_id_idx ON pending_reviews (device_id);
CREATE INDEX IF NOT EXISTS pending_reviews_received_at_idx ON pending_reviews (received_at DESC);

CREATE TABLE IF NOT EXISTS pending_review_resolution_requests (
  stable_id uuid NOT NULL,
  choice text NOT NULL CHECK (choice IN ('use-iphone', 'use-web', 'leave-unresolved')),
  requested_at timestamptz NOT NULL,
  requested_by_user_id text NOT NULL CHECK (length(requested_by_user_id) BETWEEN 1 AND 160),
  acknowledged_at timestamptz,
  PRIMARY KEY (stable_id)
);

CREATE INDEX IF NOT EXISTS pending_review_resolution_requests_acknowledged_at_idx ON pending_review_resolution_requests (acknowledged_at);
