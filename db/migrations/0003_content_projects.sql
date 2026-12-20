-- Content, knowledge, document and enterprise project domain foundations.
-- Embeddings are kept as float arrays until the target PostgreSQL provider has
-- the pgvector extension enabled; a later migration can convert them to vector.
CREATE TABLE IF NOT EXISTS architecture_cases (
  id text PRIMARY KEY,
  title text NOT NULL,
  title_en text,
  architect text,
  country text,
  city text,
  year_start integer,
  year_end integer,
  category text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS architecture_cases_category_idx ON architecture_cases(category);
CREATE INDEX IF NOT EXISTS architecture_cases_metadata_gin_idx ON architecture_cases USING gin(metadata);

CREATE TABLE IF NOT EXISTS case_media (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES architecture_cases(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'drawing', 'document', 'model', 'other')),
  storage_uri text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_media_case_idx ON case_media(case_id);

CREATE TABLE IF NOT EXISTS courses (
  id text PRIMARY KEY,
  title text NOT NULL,
  title_en text,
  programme_id text,
  academic_year text,
  credits numeric(5,2),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_version text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS courses_programme_year_idx ON courses(programme_id, academic_year);

CREATE TABLE IF NOT EXISTS course_prerequisites (
  course_id text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  prerequisite_course_id text NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  PRIMARY KEY (course_id, prerequisite_course_id),
  CHECK (course_id <> prerequisite_course_id)
);

CREATE TABLE IF NOT EXISTS documents (
  id text PRIMARY KEY,
  owner_user_id text REFERENCES users(id) ON DELETE SET NULL,
  project_id text,
  title text NOT NULL,
  mime_type text NOT NULL,
  access_scope text NOT NULL DEFAULT 'private' CHECK (access_scope IN ('private', 'project', 'organization', 'public')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_versions (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number > 0),
  content_sha256 char(64) NOT NULL,
  storage_uri text NOT NULL,
  extracted_text_uri text,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(document_id, version_number)
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id text PRIMARY KEY,
  document_version_id text NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  content text NOT NULL,
  token_count integer,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  embedding real[],
  UNIQUE(document_version_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS document_chunks_metadata_gin_idx ON document_chunks USING gin(metadata);

CREATE TABLE IF NOT EXISTS projects (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'completed')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE documents
  ADD CONSTRAINT documents_project_fk
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS project_memberships (
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'editor', 'viewer')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_documents (
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  added_by text REFERENCES users(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, document_id)
);
