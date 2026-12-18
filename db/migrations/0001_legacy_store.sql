-- Transitional compatibility store. Existing synchronous JSON consumers are
-- NOT switched to PostgreSQL by this migration. It provides a safe staging
-- landing zone while each domain is converted to async repositories.
CREATE TABLE IF NOT EXISTS app_kv_store (
  store_name text PRIMARY KEY,
  payload jsonb NOT NULL,
  source_sha256 char(64) NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_kv_store_name_check CHECK (store_name ~ '^[a-z][a-z0-9_]{1,40}$')
);
