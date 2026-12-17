-- void:allow-destructive
-- メモを持ち主ごとの3テーブルに分け、編集履歴と同卓記録への紐付けをなくす。
-- 本文・版・日時・削除状態は新しいテーブルへ移す。失うのは過去の版（note_history）と同卓記録への紐付けだけ。
-- ここから手書き。古いテーブルを参照するビューとトリガーを先に外す。
DROP VIEW v_current_players;
--> statement-breakpoint
DROP TRIGGER move_encounter_notes;
--> statement-breakpoint
CREATE TABLE `player_notes` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`markdown` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`player_id` text NOT NULL,
	`is_summary` integer DEFAULT 0 NOT NULL,
	`observed_at` integer,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`player_id`) REFERENCES `players`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "player_notes_summary_flag_check" CHECK("player_notes"."is_summary" IN (0, 1)),
	CONSTRAINT "player_notes_version_check" CHECK("player_notes"."version" > 0),
	CONSTRAINT "player_notes_observed_check" CHECK("player_notes"."is_summary" = 0 OR "player_notes"."observed_at" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_notes_summary` ON `player_notes` (`owner_id`,`player_id`) WHERE "player_notes"."is_summary" = 1 AND "player_notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `player_notes_player` ON `player_notes` (`owner_id`,`player_id`,`created_at`) WHERE "player_notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `session_notes` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`markdown` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`session_id` text NOT NULL,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`session_id`) REFERENCES `play_sessions`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_notes_version_check" CHECK("session_notes"."version" > 0)
);
--> statement-breakpoint
CREATE INDEX `session_notes_session` ON `session_notes` (`owner_id`,`session_id`,`updated_at`) WHERE "session_notes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `venue_notes` (
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`markdown` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`venue_id` text NOT NULL,
	PRIMARY KEY(`owner_id`, `id`),
	FOREIGN KEY (`owner_id`,`venue_id`) REFERENCES `venues`(`owner_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "venue_notes_version_check" CHECK("venue_notes"."version" > 0)
);
--> statement-breakpoint
CREATE INDEX `venue_notes_venue` ON `venue_notes` (`owner_id`,`venue_id`,`updated_at`) WHERE "venue_notes"."deleted_at" IS NULL;--> statement-breakpoint
-- ここから手書き。今のメモを移してから古いテーブルを消す。
INSERT INTO `player_notes` (`owner_id`, `id`, `player_id`, `is_summary`, `observed_at`, `markdown`, `version`, `created_at`, `updated_at`, `deleted_at`)
SELECT owner_id, id, player_id, is_summary, observed_at, markdown, version, created_at, updated_at, deleted_at
FROM notes WHERE player_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO `venue_notes` (`owner_id`, `id`, `venue_id`, `markdown`, `version`, `created_at`, `updated_at`, `deleted_at`)
SELECT owner_id, id, venue_id, markdown, version, created_at, updated_at, deleted_at
FROM notes WHERE venue_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO `session_notes` (`owner_id`, `id`, `session_id`, `markdown`, `version`, `created_at`, `updated_at`, `deleted_at`)
SELECT owner_id, id, session_id, markdown, version, created_at, updated_at, deleted_at
FROM notes WHERE session_id IS NOT NULL;
--> statement-breakpoint
DROP TABLE `note_history`;
--> statement-breakpoint
DROP TABLE `notes`;
--> statement-breakpoint
CREATE VIEW v_current_players AS
SELECT e.owner_id, e.session_id, s.venue_id, e.id AS encounter_id, e.player_id,
       p.name, p.version AS player_version, e.version AS encounter_version,
       e.clue, e.seat, e.joined_at, n.id AS summary_id, n.markdown AS summary, n.version AS summary_version
FROM encounters e
JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
LEFT JOIN player_notes n ON n.owner_id = p.owner_id AND n.player_id = p.id AND n.is_summary = 1 AND n.deleted_at IS NULL
WHERE s.ended_at IS NULL AND e.left_at IS NULL
  AND s.deleted_at IS NULL AND e.deleted_at IS NULL AND p.deleted_at IS NULL;
