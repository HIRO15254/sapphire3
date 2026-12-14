CREATE TABLE `editor_settings` (
	`owner_id` text NOT NULL,
	`scope` text NOT NULL,
	`highlights_json` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`owner_id`, `scope`),
	FOREIGN KEY (`owner_id`) REFERENCES `profiles`(`owner_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "editor_settings_scope_check" CHECK("editor_settings"."scope" IN ('player', 'venue', 'session')),
	CONSTRAINT "editor_settings_json_check" CHECK(json_valid("editor_settings"."highlights_json") AND json_type("editor_settings"."highlights_json") = 'array'),
	CONSTRAINT "editor_settings_version_check" CHECK("editor_settings"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `encounters` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`player_id` text NOT NULL,
	`session_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	`left_at` integer,
	`clue` text,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`player_id`) REFERENCES `players`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`,`session_id`) REFERENCES `play_sessions`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "encounters_period_check" CHECK("encounters"."left_at" >= "encounters"."joined_at"),
	CONSTRAINT "encounters_version_check" CHECK("encounters"."version" > 0)
);
--> statement-breakpoint
CREATE INDEX `encounters_recent` ON `encounters` (`owner_id`,`player_id`,`joined_at`) WHERE "encounters"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `encounters_session` ON `encounters` (`owner_id`,`session_id`,`joined_at`) WHERE "encounters"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `encounters_open` ON `encounters` (`owner_id`,`session_id`,`player_id`) WHERE "encounters"."left_at" IS NULL AND "encounters"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `encounters_player_id` ON `encounters` (`owner_id`,`player_id`,`id`);--> statement-breakpoint
CREATE TABLE `note_history` (
	`owner_id` text NOT NULL,
	`note_id` text NOT NULL,
	`version` integer NOT NULL,
	`markdown` text NOT NULL,
	`saved_at` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `note_id`, `version`),
	FOREIGN KEY (`owner_id`,`note_id`) REFERENCES `notes`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`player_id` text,
	`venue_id` text,
	`session_id` text,
	`is_summary` integer DEFAULT 0 NOT NULL,
	`encounter_id` text,
	`observed_at` integer,
	`markdown` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`edit_group` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`player_id`) REFERENCES `players`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`,`venue_id`) REFERENCES `venues`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`,`session_id`) REFERENCES `play_sessions`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`,`player_id`,`encounter_id`) REFERENCES `encounters`(`owner_id`,`player_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notes_summary_flag_check" CHECK("notes"."is_summary" IN (0, 1)),
	CONSTRAINT "notes_version_check" CHECK("notes"."version" > 0),
	CONSTRAINT "notes_single_target_check" CHECK(("notes"."player_id" IS NOT NULL) + ("notes"."venue_id" IS NOT NULL) + ("notes"."session_id" IS NOT NULL) = 1),
	CONSTRAINT "notes_summary_target_check" CHECK("notes"."is_summary" = 0 OR "notes"."player_id" IS NOT NULL),
	CONSTRAINT "notes_observation_check" CHECK(("notes"."encounter_id" IS NULL AND "notes"."observed_at" IS NULL) OR ("notes"."player_id" IS NOT NULL AND "notes"."is_summary" = 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notes_summary` ON `notes` (`owner_id`,`player_id`) WHERE "notes"."is_summary" = 1 AND "notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notes_player` ON `notes` (`owner_id`,`player_id`,`created_at`) WHERE "notes"."player_id" IS NOT NULL AND "notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notes_venue` ON `notes` (`owner_id`,`venue_id`) WHERE "notes"."venue_id" IS NOT NULL AND "notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notes_session` ON `notes` (`owner_id`,`session_id`) WHERE "notes"."session_id" IS NOT NULL AND "notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notes_encounter` ON `notes` (`owner_id`,`encounter_id`) WHERE "notes"."encounter_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `play_sessions` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`venue_id` text NOT NULL,
	`started_at` integer DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)) NOT NULL,
	`ended_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`venue_id`) REFERENCES `venues`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sessions_period_check" CHECK("play_sessions"."ended_at" >= "play_sessions"."started_at"),
	CONSTRAINT "sessions_version_check" CHECK("play_sessions"."version" > 0)
);
--> statement-breakpoint
CREATE INDEX `sessions_venue` ON `play_sessions` (`owner_id`,`venue_id`,`started_at`) WHERE "play_sessions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_one_active` ON `play_sessions` (`owner_id`) WHERE "play_sessions"."ended_at" IS NULL AND "play_sessions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `players` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`) REFERENCES `profiles`(`owner_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "players_version_check" CHECK("players"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`timezone` text DEFAULT 'Asia/Tokyo' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `taggings` (
	`owner_id` text NOT NULL,
	`player_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`owner_id`, `player_id`, `tag_id`),
	FOREIGN KEY (`owner_id`,`player_id`) REFERENCES `players`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`,`tag_id`) REFERENCES `tags`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`category` text,
	`color` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`) REFERENCES `profiles`(`owner_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "tags_name_check" CHECK(length(trim("tags"."name")) > 0),
	CONSTRAINT "tags_version_check" CHECK("tags"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `venues` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`) REFERENCES `profiles`(`owner_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "venues_name_check" CHECK(length(trim("venues"."name")) > 0),
	CONSTRAINT "venues_version_check" CHECK("venues"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`userId`);--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`publicKey` text NOT NULL,
	`userId` text NOT NULL,
	`credentialID` text NOT NULL,
	`counter` integer NOT NULL,
	`deviceType` text NOT NULL,
	`backedUp` integer NOT NULL,
	`transports` text,
	`createdAt` integer,
	`aaguid` text,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `passkey_userId_idx` ON `passkey` (`userId`);--> statement-breakpoint
CREATE INDEX `passkey_credentialID_idx` ON `passkey` (`credentialID`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`userId`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);
--> statement-breakpoint
-- ここから下は手書き。Drizzle で表現できないビューとトリガー（docs/database.sql と同じ）。
-- 人物の取り違えを訂正したとき、その区間に結び付いた観測だけを移す。
-- 削除中の観測も参照を保つ。原文の執筆・更新日時は変えない。
CREATE TRIGGER move_encounter_notes AFTER UPDATE OF player_id ON encounters
WHEN OLD.player_id <> NEW.player_id
BEGIN
  UPDATE notes SET player_id = NEW.player_id, version = version + 1
  WHERE owner_id = NEW.owner_id AND encounter_id = NEW.id;
END;
--> statement-breakpoint
-- 人物を削除しても、非表示のまま計時を続けない。終了済みの区間には触れない。
CREATE TRIGGER close_deleted_player AFTER UPDATE OF deleted_at ON players
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
BEGIN
  UPDATE encounters SET left_at = NEW.deleted_at, version = version + 1
  WHERE owner_id = NEW.owner_id AND player_id = NEW.id AND left_at IS NULL AND deleted_at IS NULL
    AND session_id IN (SELECT id FROM play_sessions
                       WHERE owner_id = NEW.owner_id AND ended_at IS NULL AND deleted_at IS NULL);
END;
--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
CREATE TRIGGER check_encounter_insert AFTER INSERT ON encounters
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.session_id)
BEGIN SELECT raise(ABORT, 'invalid encounter interval'); END;
--> statement-breakpoint
CREATE TRIGGER check_encounter_update AFTER UPDATE OF player_id, session_id, joined_at, left_at, deleted_at ON encounters
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.session_id)
BEGIN SELECT raise(ABORT, 'invalid encounter interval'); END;
--> statement-breakpoint
CREATE TRIGGER check_session_update AFTER UPDATE OF started_at, ended_at, deleted_at ON play_sessions
WHEN EXISTS (SELECT 1 FROM v_time_conflicts WHERE owner_id = NEW.owner_id AND session_id = NEW.id)
BEGIN SELECT raise(ABORT, 'session conflicts with recorded intervals'); END;
--> statement-breakpoint
-- left_at は実効退卓時刻。進行中だけ現在時刻まで集計し、履歴には現在時刻を書き込まない。
CREATE VIEW v_encounter_times AS
SELECT e.owner_id, e.id AS encounter_id, e.player_id, e.session_id, s.venue_id,
       e.joined_at, coalesce(e.left_at, s.ended_at) AS left_at,
       coalesce(e.left_at, s.ended_at, CAST(unixepoch('subsec') * 1000 AS INTEGER)) - e.joined_at AS duration_ms
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
WHERE e.deleted_at IS NULL AND s.deleted_at IS NULL AND p.deleted_at IS NULL;
--> statement-breakpoint
CREATE VIEW v_player_totals AS
SELECT owner_id, player_id, count(DISTINCT session_id) AS session_count,
       sum(duration_ms) AS total_ms
FROM v_encounter_times
GROUP BY owner_id, player_id;
--> statement-breakpoint
CREATE VIEW v_current_players AS
SELECT e.owner_id, e.session_id, s.venue_id, e.id AS encounter_id, e.player_id,
       p.name, p.version AS player_version, e.version AS encounter_version,
       e.clue, e.joined_at, n.id AS summary_id, n.markdown AS summary, n.version AS summary_version
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
LEFT JOIN notes n ON n.owner_id = p.owner_id AND n.player_id = p.id AND n.is_summary = 1 AND n.deleted_at IS NULL
WHERE s.ended_at IS NULL AND e.left_at IS NULL
  AND s.deleted_at IS NULL AND e.deleted_at IS NULL AND p.deleted_at IS NULL;
