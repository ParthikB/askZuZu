-- Run this once in the Neon SQL editor to create the usage tracking table.
-- If the table already exists, run just the ALTER TABLE statements at the bottom.

CREATE TABLE IF NOT EXISTS usage_logs (
  id                   SERIAL       PRIMARY KEY,
  session_token        TEXT         NOT NULL,
  user_age             INTEGER      NOT NULL,
  device_type          TEXT         NOT NULL,        -- 'mobile' | 'desktop'
  timestamp            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  child_question       TEXT         NOT NULL,
  zuzu_response        TEXT         NOT NULL,
  was_redirected       BOOLEAN      NOT NULL DEFAULT FALSE,
  time_spent_seconds   INTEGER,                      -- NULL until user clicks "Ask another"
  feedback_rating      TEXT,                         -- 'up' | 'down' | NULL
  feedback_tags        TEXT[],                       -- e.g. {'It is very lengthy.'}
  word_clicks          TEXT[]                        -- vocabulary badges tapped, e.g. {'photosynthesis'}
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_session   ON usage_logs (session_token);
CREATE INDEX IF NOT EXISTS idx_usage_logs_timestamp ON usage_logs (timestamp);

-- If upgrading an existing table, run these separately:
-- ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS feedback_rating TEXT;
-- ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS feedback_tags TEXT[];
-- ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS word_clicks TEXT[];

-- Parent feedback collected via the in-app modal.
CREATE TABLE IF NOT EXISTS zuzu_feedback (
  id           SERIAL       PRIMARY KEY,
  rating       INTEGER      NOT NULL CHECK (rating BETWEEN 1 AND 5),
  suggestions  TEXT         NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Lightweight first-visit tracker (no PII — only timestamp + device type).
-- Populated once per browser via the zuzu_visited localStorage flag.
CREATE TABLE IF NOT EXISTS unique_opens (
  id          SERIAL       PRIMARY KEY,
  timestamp   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  device_type TEXT         NOT NULL   -- 'mobile' | 'desktop'
);

CREATE INDEX IF NOT EXISTS idx_unique_opens_timestamp ON unique_opens (timestamp);

-- Every session open — new and repeat. Used to calculate repeat rate.
-- is_repeat = false on first visit, true on every subsequent visit.
CREATE TABLE IF NOT EXISTS session_opens (
  id          SERIAL       PRIMARY KEY,
  timestamp   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  device_type TEXT         NOT NULL,  -- 'mobile' | 'desktop'
  is_repeat   BOOLEAN      NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_opens_timestamp ON session_opens (timestamp);

-- Owner/testing marker (added 2026-12-06). Visiting the site with ?me=on marks
-- a browser; its visits and questions are stored with is_internal = true so
-- analytics can leave them out. Run before deploying the code that writes it.
ALTER TABLE usage_logs    ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE session_opens ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE unique_opens  ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;

-- Follow-up question chip (2026-12-08). suggested_question is the chip shown
-- under this answer (NULL when none), one per line since 2026-12-11, when up
-- to 3 are shown; from_chip marks a question the child asked by tapping one of
-- the previous answer's chips. Tap rate = from_chip rows / rows with a
-- suggested_question.
ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS from_chip          BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS suggested_question TEXT;

-- Failed calls (2026-12-11): one row per call that got no answer, so a question
-- whose automatic retry also failed has two rows. Answered questions are in
-- usage_logs. reason and outcome values are explained in lib/call-failures.ts;
-- attempt is 2 for the automatic retry; after_try_again means the child had
-- tapped "Try again".
CREATE TABLE IF NOT EXISTS failed_calls (
  id              SERIAL PRIMARY KEY,
  timestamp       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  session_token   TEXT         NOT NULL,
  user_age        INTEGER      NOT NULL,
  device_type     TEXT         NOT NULL,
  child_question  TEXT         NOT NULL,
  is_internal     BOOLEAN      NOT NULL DEFAULT FALSE,
  after_try_again BOOLEAN      NOT NULL DEFAULT FALSE,
  attempt         SMALLINT     NOT NULL,
  reason          TEXT         NOT NULL,
  detail          TEXT         NOT NULL DEFAULT '',
  duration_ms     INTEGER      NOT NULL DEFAULT 0,
  outcome         TEXT         NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_failed_calls_timestamp ON failed_calls (timestamp);

-- First-visit intro (2026-12-12). Run before deploying the code that writes it.
-- from_example marks a question asked by tapping an example question on the
-- empty Ask screen. session_opens.session_token is the visit's random token
-- (the same one saved with its questions), so the dashboard can show how many
-- first visits ask at least one question; rows before this change have NULL.
-- parents_page_opens has one row per open of the "For parents" link.
ALTER TABLE usage_logs    ADD COLUMN IF NOT EXISTS from_example BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE session_opens ADD COLUMN IF NOT EXISTS session_token TEXT;
CREATE TABLE IF NOT EXISTS parents_page_opens (
  id             SERIAL      PRIMARY KEY,
  timestamp      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  device_type    TEXT        NOT NULL,
  is_first_visit BOOLEAN     NOT NULL,
  is_internal    BOOLEAN     NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_parents_page_opens_timestamp ON parents_page_opens (timestamp);
