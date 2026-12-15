-- sapphire3 PoC / レビュー用。アプリのマイグレーションではない。
-- SQLite 3.42+（unixepoch の subsec）、JSON関数、外部キー有効。日時はUTCミリ秒。
PRAGMA foreign_keys = ON;

-- 本人と店舗 -------------------------------------------------------------
CREATE TABLE profiles (
  owner_id TEXT PRIMARY KEY, -- 認証済みの Better Auth user.id
  timezone TEXT NOT NULL DEFAULT 'Asia/Tokyo'
) STRICT, WITHOUT ROWID;

CREATE TABLE venues (
  owner_id TEXT NOT NULL REFERENCES profiles(owner_id),
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id)
) STRICT, WITHOUT ROWID;

-- セッション終了は1行の更新で同卓中の全員に適用する。
CREATE TABLE play_sessions (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  venue_id TEXT NOT NULL,
  started_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  ended_at INTEGER,
  seat_count INTEGER NOT NULL DEFAULT 9, -- 卓の席数。途中でも変えられる
  self_seat INTEGER, -- 自分の席。NULL は未設定
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, venue_id) REFERENCES venues,
  CHECK (ended_at >= started_at)
) STRICT, WITHOUT ROWID;
CREATE INDEX sessions_venue ON play_sessions(owner_id, venue_id, started_at) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX sessions_one_active ON play_sessions(owner_id)
  WHERE ended_at IS NULL AND deleted_at IS NULL;

-- 人物と同卓 -------------------------------------------------------------
CREATE TABLE players (
  owner_id TEXT NOT NULL REFERENCES profiles(owner_id),
  id TEXT NOT NULL,
  name TEXT, -- NULL は Anonymous
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id)
) STRICT, WITHOUT ROWID;

-- 入卓ごとに1行。店舗は所属するセッションから取得する。
CREATE TABLE encounters (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  left_at INTEGER, -- 個別に退卓したときだけ記録。未指定ならセッション終了に従う
  clue TEXT,
  seat INTEGER, -- この区間に座っていた席。NULL は未設定
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id),
  UNIQUE (owner_id, player_id, id),
  FOREIGN KEY (owner_id, player_id) REFERENCES players,
  FOREIGN KEY (owner_id, session_id) REFERENCES play_sessions,
  CHECK (left_at >= joined_at)
) STRICT, WITHOUT ROWID;
CREATE INDEX encounters_recent ON encounters(owner_id, player_id, joined_at) WHERE deleted_at IS NULL;
CREATE INDEX encounters_session ON encounters(owner_id, session_id, joined_at) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX encounters_open ON encounters(owner_id, session_id, player_id)
  WHERE left_at IS NULL AND deleted_at IS NULL;

-- メモ。本文の所有先は必ず1つ。同卓は観測に任意で付く補足情報。------------
CREATE TABLE notes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  player_id TEXT,
  venue_id TEXT,
  session_id TEXT,
  is_summary INTEGER NOT NULL DEFAULT 0 CHECK (is_summary IN (0,1)),
  encounter_id TEXT,
  observed_at INTEGER,
  markdown TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  edit_group TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, player_id) REFERENCES players,
  FOREIGN KEY (owner_id, venue_id) REFERENCES venues,
  FOREIGN KEY (owner_id, session_id) REFERENCES play_sessions,
  FOREIGN KEY (owner_id, player_id, encounter_id) REFERENCES encounters(owner_id, player_id, id),
  CHECK ((player_id IS NOT NULL) + (venue_id IS NOT NULL) + (session_id IS NOT NULL) = 1),
  CHECK (is_summary = 0 OR player_id IS NOT NULL),
  CHECK ((encounter_id IS NULL AND observed_at IS NULL) OR (player_id IS NOT NULL AND is_summary = 0))
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX notes_summary ON notes(owner_id, player_id) WHERE is_summary = 1 AND deleted_at IS NULL;
CREATE INDEX notes_player ON notes(owner_id, player_id, created_at) WHERE player_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX notes_venue ON notes(owner_id, venue_id) WHERE venue_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX notes_session ON notes(owner_id, session_id) WHERE session_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX notes_encounter ON notes(owner_id, encounter_id) WHERE encounter_id IS NOT NULL;

-- 人物の取り違えを訂正したとき、その区間に結び付いた観測だけを移す。
-- 削除中の観測も参照を保つ。原文の執筆・更新日時は変えない。
CREATE TRIGGER move_encounter_notes AFTER UPDATE OF player_id ON encounters
WHEN OLD.player_id <> NEW.player_id
BEGIN
  UPDATE notes SET player_id = NEW.player_id, version = version + 1
  WHERE owner_id = NEW.owner_id AND encounter_id = NEW.id;
END;

-- 人物を削除しても、非表示のまま計時を続けない。終了済みの区間には触れない。
CREATE TRIGGER close_deleted_player AFTER UPDATE OF deleted_at ON players
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
BEGIN
  UPDATE encounters SET left_at = NEW.deleted_at, version = version + 1
  WHERE owner_id = NEW.owner_id AND player_id = NEW.id AND left_at IS NULL AND deleted_at IS NULL
    AND session_id IN (SELECT id FROM play_sessions
                       WHERE owner_id = NEW.owner_id AND ended_at IS NULL AND deleted_at IS NULL);
END;

-- 再開時に削除中の相手まで同卓中に戻さない。終了を引き継いでいた区間だけを固定する。
-- 既に期間外になった削除済み区間は、復元時に時刻の訂正が必要。
CREATE TRIGGER preserve_deleted_departures BEFORE UPDATE OF ended_at ON play_sessions
WHEN OLD.ended_at IS NOT NULL AND NEW.ended_at IS NULL
BEGIN
  UPDATE encounters SET left_at = OLD.ended_at, version = version + 1
  WHERE owner_id = OLD.owner_id AND session_id = OLD.id AND left_at IS NULL
    AND joined_at <= OLD.ended_at
    AND (deleted_at IS NOT NULL OR EXISTS (
      SELECT 1 FROM players p WHERE p.owner_id = OLD.owner_id
        AND p.id = encounters.player_id AND p.deleted_at IS NOT NULL
    ));
END;

CREATE TABLE note_history (
  owner_id TEXT NOT NULL,
  note_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  markdown TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, note_id, version),
  FOREIGN KEY (owner_id, note_id) REFERENCES notes
) STRICT, WITHOUT ROWID;

CREATE TABLE editor_settings (
  owner_id TEXT NOT NULL REFERENCES profiles(owner_id),
  scope TEXT NOT NULL CHECK (scope IN ('player','venue','session')),
  highlights_json TEXT NOT NULL CHECK (json_valid(highlights_json) AND json_type(highlights_json) = 'array'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (owner_id, scope)
) STRICT, WITHOUT ROWID;

CREATE TABLE tags (
  owner_id TEXT NOT NULL REFERENCES profiles(owner_id),
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category TEXT,
  color TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at INTEGER,
  PRIMARY KEY (owner_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE taggings (
  owner_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, player_id, tag_id),
  FOREIGN KEY (owner_id, player_id) REFERENCES players,
  FOREIGN KEY (owner_id, tag_id) REFERENCES tags
) STRICT, WITHOUT ROWID;

-- 訂正・復元でも同卓時間を二重加算しない。
-- 期間は [開始, 終了)。個別の終了がなければセッション終了、進行中なら上限なし。
CREATE VIEW v_time_conflicts AS
SELECT e.owner_id, e.session_id
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
WHERE e.deleted_at IS NULL AND s.deleted_at IS NULL AND (
  e.joined_at < s.started_at OR coalesce(e.left_at, e.joined_at) > s.ended_at
  OR coalesce(e.left_at, e.joined_at) > CAST(unixepoch('subsec') * 1000 AS INTEGER)
  OR EXISTS (
    SELECT 1 FROM encounters x
    JOIN play_sessions t ON t.owner_id = x.owner_id AND t.id = x.session_id
    WHERE x.owner_id = e.owner_id AND x.player_id = e.player_id AND x.id <> e.id
      AND x.deleted_at IS NULL AND t.deleted_at IS NULL
      AND max(e.joined_at, x.joined_at) < min(
        coalesce(e.left_at, s.ended_at, 9223372036854775807),
        coalesce(x.left_at, t.ended_at, 9223372036854775807))
  )
);

CREATE TRIGGER check_encounter_insert AFTER INSERT ON encounters
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.session_id)
BEGIN SELECT raise(ABORT, 'invalid encounter interval'); END;

CREATE TRIGGER check_encounter_update AFTER UPDATE OF player_id, session_id, joined_at, left_at, deleted_at ON encounters
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.session_id)
BEGIN SELECT raise(ABORT, 'invalid encounter interval'); END;

CREATE TRIGGER check_session_update AFTER UPDATE OF started_at, ended_at, deleted_at ON play_sessions
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.id)
BEGIN SELECT raise(ABORT, 'session conflicts with recorded intervals'); END;

-- left_at は実効退卓時刻。進行中だけ現在時刻まで集計し、履歴には現在時刻を書き込まない。
CREATE VIEW v_encounter_times AS
SELECT e.owner_id, e.id AS encounter_id, e.player_id, e.session_id, s.venue_id,
       e.joined_at, coalesce(e.left_at, s.ended_at) AS left_at,
       coalesce(e.left_at, s.ended_at, CAST(unixepoch('subsec') * 1000 AS INTEGER)) - e.joined_at AS duration_ms
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
WHERE e.deleted_at IS NULL AND s.deleted_at IS NULL AND p.deleted_at IS NULL;

CREATE VIEW v_player_totals AS
SELECT owner_id, player_id, count(DISTINCT session_id) AS session_count,
       sum(duration_ms) AS total_ms
FROM v_encounter_times
GROUP BY owner_id, player_id;

CREATE VIEW v_current_players AS
SELECT e.owner_id, e.session_id, s.venue_id, e.id AS encounter_id, e.player_id,
       p.name, p.version AS player_version, e.version AS encounter_version,
       e.clue, e.seat, e.joined_at, n.id AS summary_id, n.markdown AS summary, n.version AS summary_version
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
LEFT JOIN notes n ON n.owner_id = p.owner_id AND n.player_id = p.id AND n.is_summary = 1 AND n.deleted_at IS NULL
WHERE s.ended_at IS NULL AND e.left_at IS NULL
  AND s.deleted_at IS NULL AND e.deleted_at IS NULL AND p.deleted_at IS NULL;
