-- Owner-managed external links shown on the public About page.
CREATE TABLE IF NOT EXISTS external_links (
  id text PRIMARY KEY,
  title_zh varchar(120) NOT NULL DEFAULT '',
  title_en varchar(120) NOT NULL DEFAULT '',
  description_zh varchar(300) NOT NULL DEFAULT '',
  description_en varchar(300) NOT NULL DEFAULT '',
  url text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 100 CHECK (display_order BETWEEN 0 AND 9999),
  created_at timestamptz NOT NULL,
  created_by varchar(40) NOT NULL DEFAULT 'owner',
  updated_at timestamptz,
  updated_by varchar(40)
);
CREATE INDEX IF NOT EXISTS external_links_public_order_idx
  ON external_links (display_order, created_at) WHERE enabled = true;

-- Per-domain import markers protect the transition from legacy JSON files.
CREATE TABLE IF NOT EXISTS admin_config_imports (
  store_name text PRIMARY KEY CHECK (store_name IN ('links', 'mcp_skills')),
  source_sha256 char(64) NOT NULL,
  imported_rows integer NOT NULL CHECK (imported_rows >= 0),
  imported_at timestamptz NOT NULL DEFAULT now()
);
