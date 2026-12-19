-- Owner runtime settings. Sensitive NVIDIA API keys are AES-256-GCM envelopes,
-- never plaintext; the encryption key remains an application environment secret.
CREATE TABLE IF NOT EXISTS runtime_settings (
  id text PRIMARY KEY CHECK (id = 'owner'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS runtime_settings_imports (
  id text PRIMARY KEY CHECK (id = 'owner'),
  source_sha256 char(64) NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
