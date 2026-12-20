-- Owner-managed external HTTP MCP endpoint registry. Built-in skills remain code-defined.
CREATE TABLE IF NOT EXISTS mcp_skill_endpoints (
  id varchar(41) PRIMARY KEY,
  name varchar(80) NOT NULL,
  name_en varchar(80) NOT NULL DEFAULT '',
  description varchar(400) NOT NULL DEFAULT '',
  description_en varchar(400) NOT NULL DEFAULT '',
  endpoint varchar(500) NOT NULL,
  tools jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tools) = 'array'),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by varchar(40) NOT NULL DEFAULT 'owner'
);
CREATE INDEX IF NOT EXISTS mcp_skill_endpoints_enabled_idx
  ON mcp_skill_endpoints (enabled, id);
