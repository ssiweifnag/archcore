-- High-volume pageview and named-event telemetry with bounded retention.
CREATE TABLE IF NOT EXISTS product_metrics (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('pageview', 'event')),
  occurred_at timestamptz NOT NULL,
  path varchar(200),
  ref varchar(200),
  event_type varchar(40),
  name varchar(120),
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS product_metrics_kind_time_idx
  ON product_metrics(kind, occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS product_metrics_page_path_time_idx
  ON product_metrics(path, occurred_at DESC) WHERE kind = 'pageview';
CREATE INDEX IF NOT EXISTS product_metrics_event_type_time_idx
  ON product_metrics(event_type, occurred_at DESC) WHERE kind = 'event';

-- Records the guarded migration of the legacy metrics.json snapshot.
CREATE TABLE IF NOT EXISTS product_metrics_imports (
  store_name text PRIMARY KEY CHECK (store_name = 'metrics'),
  source_sha256 char(64) NOT NULL,
  imported_rows integer NOT NULL CHECK (imported_rows >= 0),
  imported_at timestamptz NOT NULL DEFAULT now()
);
