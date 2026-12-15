-- void:allow-destructive
-- （下の DROP VIEW は直後に同じ名前で作り直すので、データは失わない）
ALTER TABLE `encounters` ADD `seat` integer;--> statement-breakpoint
ALTER TABLE `play_sessions` ADD `seat_count` integer DEFAULT 9 NOT NULL;--> statement-breakpoint
ALTER TABLE `play_sessions` ADD `self_seat` integer;--> statement-breakpoint
-- ここから手書き。現在の卓に席番号を出すため、ビューを作り直す。
DROP VIEW v_current_players;
--> statement-breakpoint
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
