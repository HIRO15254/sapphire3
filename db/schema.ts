// 設計の正は docs/database.md と docs/database.sql。
// ビューとトリガーは Drizzle で表現できないため、初回マイグレーションの末尾に直接書いている。
import { sql } from "void/db";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "void/schema-d1";

const version = () => integer("version").notNull().default(1);
const deletedAt = () => integer("deleted_at");

export const profiles = sqliteTable("profiles", {
  // 認証済みの Better Auth user.id
  ownerId: text("owner_id").primaryKey(),
  timezone: text("timezone").notNull().default("Asia/Tokyo"),
});

export const venues = sqliteTable(
  "venues",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.ownerId),
    id: text("id").notNull(),
    name: text("name").notNull(),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    check("venues_name_check", sql`length(trim(${t.name})) > 0`),
    check("venues_version_check", sql`${t.version} > 0`),
  ],
);

// セッション終了は1行の更新で同卓中の全員に適用する。
export const playSessions = sqliteTable(
  "play_sessions",
  {
    ownerId: text("owner_id").notNull(),
    id: text("id").notNull(),
    venueId: text("venue_id").notNull(),
    startedAt: integer("started_at")
      .notNull()
      .default(sql`(CAST(unixepoch('subsec') * 1000 AS INTEGER))`),
    endedAt: integer("ended_at"),
    // 卓の席数。セッションの途中でも変えられる
    seatCount: integer("seat_count").notNull().default(9),
    // 自分の席。NULL は未設定
    selfSeat: integer("self_seat"),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    foreignKey({ columns: [t.ownerId, t.venueId], foreignColumns: [venues.ownerId, venues.id] }),
    check("sessions_period_check", sql`${t.endedAt} >= ${t.startedAt}`),
    check("sessions_version_check", sql`${t.version} > 0`),
    index("sessions_venue")
      .on(t.ownerId, t.venueId, t.startedAt)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("sessions_one_active")
      .on(t.ownerId)
      .where(sql`${t.endedAt} IS NULL AND ${t.deletedAt} IS NULL`),
  ],
);

export const players = sqliteTable(
  "players",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.ownerId),
    id: text("id").notNull(),
    // NULL は仮登録
    name: text("name"),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    check("players_version_check", sql`${t.version} > 0`),
  ],
);

// 入卓ごとに1行。店舗は所属するセッションから取得する。
export const encounters = sqliteTable(
  "encounters",
  {
    ownerId: text("owner_id").notNull(),
    id: text("id").notNull(),
    playerId: text("player_id").notNull(),
    sessionId: text("session_id").notNull(),
    joinedAt: integer("joined_at").notNull(),
    // 個別に退卓したときだけ記録。未指定ならセッション終了に従う
    leftAt: integer("left_at"),
    clue: text("clue"),
    // 席番号。NULL は未設定（履歴から追加した区間など）
    seat: integer("seat"),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    unique("encounters_player_id").on(t.ownerId, t.playerId, t.id),
    foreignKey({ columns: [t.ownerId, t.playerId], foreignColumns: [players.ownerId, players.id] }),
    foreignKey({
      columns: [t.ownerId, t.sessionId],
      foreignColumns: [playSessions.ownerId, playSessions.id],
    }),
    check("encounters_period_check", sql`${t.leftAt} >= ${t.joinedAt}`),
    check("encounters_version_check", sql`${t.version} > 0`),
    index("encounters_recent")
      .on(t.ownerId, t.playerId, t.joinedAt)
      .where(sql`${t.deletedAt} IS NULL`),
    index("encounters_session")
      .on(t.ownerId, t.sessionId, t.joinedAt)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("encounters_open")
      .on(t.ownerId, t.sessionId, t.playerId)
      .where(sql`${t.leftAt} IS NULL AND ${t.deletedAt} IS NULL`),
  ],
);

// メモ。本文の所有先は必ず1つ。同卓は観測に任意で付く補足情報。
export const notes = sqliteTable(
  "notes",
  {
    ownerId: text("owner_id").notNull(),
    id: text("id").notNull(),
    playerId: text("player_id"),
    venueId: text("venue_id"),
    sessionId: text("session_id"),
    isSummary: integer("is_summary").notNull().default(0),
    encounterId: text("encounter_id"),
    observedAt: integer("observed_at"),
    markdown: text("markdown").notNull(),
    version: version(),
    editGroup: text("edit_group").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    foreignKey({ columns: [t.ownerId, t.playerId], foreignColumns: [players.ownerId, players.id] }),
    foreignKey({ columns: [t.ownerId, t.venueId], foreignColumns: [venues.ownerId, venues.id] }),
    foreignKey({
      columns: [t.ownerId, t.sessionId],
      foreignColumns: [playSessions.ownerId, playSessions.id],
    }),
    foreignKey({
      columns: [t.ownerId, t.playerId, t.encounterId],
      foreignColumns: [encounters.ownerId, encounters.playerId, encounters.id],
    }),
    check("notes_summary_flag_check", sql`${t.isSummary} IN (0, 1)`),
    check("notes_version_check", sql`${t.version} > 0`),
    check(
      "notes_single_target_check",
      sql`(${t.playerId} IS NOT NULL) + (${t.venueId} IS NOT NULL) + (${t.sessionId} IS NOT NULL) = 1`,
    ),
    check("notes_summary_target_check", sql`${t.isSummary} = 0 OR ${t.playerId} IS NOT NULL`),
    check(
      "notes_observation_check",
      sql`(${t.encounterId} IS NULL AND ${t.observedAt} IS NULL) OR (${t.playerId} IS NOT NULL AND ${t.isSummary} = 0)`,
    ),
    uniqueIndex("notes_summary")
      .on(t.ownerId, t.playerId)
      .where(sql`${t.isSummary} = 1 AND ${t.deletedAt} IS NULL`),
    index("notes_player")
      .on(t.ownerId, t.playerId, t.createdAt)
      .where(sql`${t.playerId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("notes_venue")
      .on(t.ownerId, t.venueId)
      .where(sql`${t.venueId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("notes_session")
      .on(t.ownerId, t.sessionId)
      .where(sql`${t.sessionId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("notes_encounter")
      .on(t.ownerId, t.encounterId)
      .where(sql`${t.encounterId} IS NOT NULL`),
  ],
);

export const noteHistory = sqliteTable(
  "note_history",
  {
    ownerId: text("owner_id").notNull(),
    noteId: text("note_id").notNull(),
    version: integer("version").notNull(),
    markdown: text("markdown").notNull(),
    savedAt: integer("saved_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.noteId, t.version] }),
    foreignKey({ columns: [t.ownerId, t.noteId], foreignColumns: [notes.ownerId, notes.id] }),
  ],
);

export const editorSettings = sqliteTable(
  "editor_settings",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.ownerId),
    scope: text("scope").notNull(),
    highlightsJson: text("highlights_json").notNull(),
    version: version(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.scope] }),
    check("editor_settings_scope_check", sql`${t.scope} IN ('player', 'venue', 'session')`),
    check(
      "editor_settings_json_check",
      sql`json_valid(${t.highlightsJson}) AND json_type(${t.highlightsJson}) = 'array'`,
    ),
    check("editor_settings_version_check", sql`${t.version} > 0`),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => profiles.ownerId),
    id: text("id").notNull(),
    name: text("name").notNull(),
    category: text("category"),
    color: text("color").notNull(),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.id] }),
    check("tags_name_check", sql`length(trim(${t.name})) > 0`),
    check("tags_version_check", sql`${t.version} > 0`),
  ],
);

export const taggings = sqliteTable(
  "taggings",
  {
    ownerId: text("owner_id").notNull(),
    playerId: text("player_id").notNull(),
    tagId: text("tag_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.playerId, t.tagId] }),
    foreignKey({ columns: [t.ownerId, t.playerId], foreignColumns: [players.ownerId, players.id] }),
    foreignKey({ columns: [t.ownerId, t.tagId], foreignColumns: [tags.ownerId, tags.id] }),
  ],
);
