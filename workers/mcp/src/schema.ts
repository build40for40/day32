/** Append-only: once the Worker has been deployed, never edit a migration, add a new one. */
const migrations: string[] = [
  `
  CREATE TABLE files (
    path TEXT PRIMARY KEY,
    body TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE file_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('created', 'modified')),
    body TEXT NOT NULL,
    actor TEXT NOT NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX file_versions_path ON file_versions (path, id);
  CREATE TABLE links (src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY (src, dst));
  CREATE INDEX links_dst ON links (dst);
  CREATE VIRTUAL TABLE recall_index USING fts5(source UNINDEXED, key UNINDEXED, ref, text, tokenize = 'porter unicode61 remove_diacritics 2');
  `,
  `
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    level TEXT NOT NULL DEFAULT '',
    interests TEXT NOT NULL DEFAULT '[]',
    study TEXT,
    practice TEXT,
    styles TEXT NOT NULL DEFAULT '[]',
    active_style TEXT NOT NULL DEFAULT 'socratic-tutor',
    preferences TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    x TEXT NOT NULL,
    y TEXT NOT NULL,
    motivation TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'dropped')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE courses (
    id TEXT PRIMARY KEY,
    goal_id TEXT NOT NULL REFERENCES goals (id),
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    colour TEXT NOT NULL DEFAULT 'clay' CHECK (colour IN ('clay', 'moss', 'indigo', 'ochre', 'plum')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
    success TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    next_action TEXT NOT NULL DEFAULT '',
    milestones TEXT NOT NULL DEFAULT '[]',
    steps TEXT NOT NULL DEFAULT '[]',
    changes TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX courses_goal ON courses (goal_id);
  CREATE TABLE topics (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses (id),
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    prerequisites TEXT NOT NULL DEFAULT '[]',
    level INTEGER CHECK (level BETWEEN 0 AND 5),
    evidence TEXT NOT NULL DEFAULT '[]',
    gaps TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE INDEX topics_course ON topics (course_id, position);
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    course_id TEXT,
    step_id TEXT,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('study', 'practice')),
    minutes INTEGER NOT NULL,
    summary TEXT NOT NULL,
    learner_notes TEXT NOT NULL DEFAULT '',
    topic_ids TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX sessions_date ON sessions (date);
  CREATE TABLE checks (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('check', 'quiz', 'diagnostic')),
    results TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX checks_date ON checks (date);
  CREATE TABLE reflections (
    id TEXT PRIMARY KEY,
    course_id TEXT,
    date TEXT NOT NULL,
    summary TEXT NOT NULL,
    learner_said TEXT NOT NULL DEFAULT '',
    requests TEXT NOT NULL DEFAULT '[]',
    limits TEXT NOT NULL DEFAULT '[]',
    next_action TEXT NOT NULL DEFAULT '',
    check_ids TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX reflections_date ON reflections (date);
  CREATE TABLE dreams (
    id TEXT PRIMARY KEY,
    reflection_id TEXT NOT NULL,
    course_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('queued', 'pending', 'confirmed', 'dismissed', 'failed', 'empty')),
    summary TEXT NOT NULL DEFAULT '',
    changes TEXT NOT NULL DEFAULT '[]',
    model TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX dreams_status ON dreams (status, created_at);
  `,
  `
  CREATE TABLE lessons (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    step_id TEXT NOT NULL,
    topic_id TEXT,
    previous_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    learner_notes TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT,
    UNIQUE(course_id, step_id, previous_id)
  );
  `,
  `ALTER TABLE lessons ADD COLUMN resources TEXT NOT NULL DEFAULT '[]';`,
  `
  ALTER TABLE courses ADD COLUMN phases TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE courses ADD COLUMN start_date TEXT;
  ALTER TABLE courses ADD COLUMN target_end_date TEXT;
  ALTER TABLE courses ADD COLUMN horizon_weeks INTEGER;
  ALTER TABLE courses ADD COLUMN schedule TEXT;
  ALTER TABLE checks  ADD COLUMN phase_id TEXT;
  `,
];

export const SCHEMA_VERSION = migrations.length;
/** The version whose recall index covers every source: a database that started below it needs the index backfilled. */
export const RECALL_INDEX_VERSION = 1;
/** The version that gives courses phases: a database that started below it has its courses moved into phases once. */
export const PHASES_VERSION = 5;

/** Applies pending migrations, up to `to`, and returns the version the database started at. */
export function migrate(sql: SqlStorage, now: string, to = migrations.length): number {
  sql.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const from = sql.exec<{ version: number }>("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations").one().version;
  for (let version = from + 1; version <= to; version++) {
    sql.exec(migrations[version - 1]);
    sql.exec("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", version, now);
  }
  return from;
}
