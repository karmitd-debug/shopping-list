CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  invite TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  revision INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  sent_date TEXT
);
