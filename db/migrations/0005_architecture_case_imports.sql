-- Provenance markers for the guarded import of mutable case records.
CREATE TABLE IF NOT EXISTS architecture_case_imports (
  store_name text PRIMARY KEY CHECK (store_name IN ('custom_cases', 'auto_cases')),
  source_sha256 char(64) NOT NULL,
  imported_rows integer NOT NULL CHECK (imported_rows >= 0),
  imported_at timestamptz NOT NULL DEFAULT now()
);
