CREATE TABLE IF NOT EXISTS source_audits (
  start_day TEXT NOT NULL, end_day TEXT NOT NULL, source TEXT NOT NULL,
  method TEXT NOT NULL, checked TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY(start_day,end_day,source,method,checked)
);
CREATE INDEX IF NOT EXISTS audit_time ON source_audits(checked DESC);
CREATE TABLE IF NOT EXISTS provider_secrets (
  provider TEXT PRIMARY KEY, sealed TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0
);
