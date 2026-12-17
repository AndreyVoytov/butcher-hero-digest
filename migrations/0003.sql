CREATE TABLE IF NOT EXISTS studio_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_posts (
  url TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_day ON studio_posts(day);
