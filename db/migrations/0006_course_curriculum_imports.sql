-- Provenance and legacy override snapshot for the FCU architecture curriculum import.
CREATE TABLE IF NOT EXISTS course_curriculum_imports (
  id text PRIMARY KEY CHECK (id = 'fcu-114-p01'),
  source_sha256 char(64) NOT NULL,
  imported_courses integer NOT NULL CHECK (imported_courses >= 0),
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS course_curriculum_state (
  id text PRIMARY KEY CHECK (id = 'fcu-114-p01'),
  programme_id text NOT NULL,
  curriculum_base text NOT NULL,
  important_courses jsonb,
  legacy_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
