// サーバー専用。論理削除と取り消し。
import { z } from "zod";
import type { deleteSchema, restoreSchema } from "../shared/schemas";
import { formatDateTime } from "../shared/time";
import type { Page, TrashItem, TrashKind } from "../shared/types";
import { all, first, run, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";

const tables: Record<TrashKind, Parameters<typeof rejectNoChange>[0]> = {
  venue: "venues",
  session: "play_sessions",
  player: "players",
  encounter: "encounters",
  playerNote: "player_notes",
  venueNote: "venue_notes",
  sessionNote: "session_notes",
  tag: "tags",
};
const now = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";

type TrashRow = {
  kind: TrashKind;
  id: string;
  version: number;
  label: string;
  deletedAt: number;
  start: number | null;
  end: number | null;
  sessionId: string | null;
  sessionEndedAt: number | null;
  sessionDeleted: number;
  excerpt: string | null;
};

export async function listTrash(
  ownerId: string,
  cursor: string | null,
  timezone: string,
): Promise<Page<TrashItem>> {
  let key: { time: number; kind: string; id: string } | null = null;
  if (cursor) {
    try {
      key = z
        .object({ time: z.number(), kind: z.string(), id: z.string() })
        .parse(JSON.parse(decodeURIComponent(atob(cursor))));
    } catch {
      conflict("Couldn't load more of the list. Reopen the list.");
    }
  }
  const rows = await all<TrashRow>(
    `WITH basic AS (
    SELECT 'venue' AS kind, id, version, name AS label, deleted_at AS deletedAt, NULL AS start, NULL AS end,
      NULL AS sessionId, NULL AS sessionEndedAt, 0 AS sessionDeleted, NULL AS excerpt FROM venues WHERE owner_id = ?1 AND deleted_at IS NOT NULL
    UNION ALL SELECT 'player', p.id, p.version, coalesce(p.name, 'Anonymous · ' || substr(p.id, 1, 6)), p.deleted_at,
      NULL, NULL, NULL, NULL, 0, NULL FROM players p WHERE p.owner_id = ?1 AND p.deleted_at IS NOT NULL
    UNION ALL SELECT 'tag', id, version, name, deleted_at, NULL, NULL, NULL, NULL, 0, NULL FROM tags WHERE owner_id = ?1 AND deleted_at IS NOT NULL
    ), timed(kind, id, version, label, deletedAt, start, end, sessionId, sessionEndedAt, sessionDeleted, excerpt) AS (
    SELECT 'session', s.id, s.version, v.name, s.deleted_at, s.started_at, s.ended_at, NULL, NULL, 0, NULL
      FROM play_sessions s JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id WHERE s.owner_id = ?1 AND s.deleted_at IS NOT NULL
    UNION ALL SELECT 'encounter', e.id, e.version, coalesce(p.name, 'Anonymous · ' || substr(p.id, 1, 6)) || ' / ' || v.name,
      e.deleted_at, e.joined_at, e.left_at, s.id, s.ended_at, s.deleted_at IS NOT NULL, NULL
      FROM encounters e JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
      JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
      JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id WHERE e.owner_id = ?1 AND e.deleted_at IS NOT NULL
    UNION ALL SELECT 'playerNote', n.id, n.version, coalesce(p.name, 'Anonymous · ' || substr(p.id, 1, 6)),
      n.deleted_at, NULL, NULL, NULL, NULL, 0, substr(n.markdown, 1, 80)
      FROM player_notes n JOIN players p ON p.owner_id = n.owner_id AND p.id = n.player_id
      WHERE n.owner_id = ?1 AND n.deleted_at IS NOT NULL
    UNION ALL SELECT 'venueNote', n.id, n.version, v.name, n.deleted_at, NULL, NULL, NULL, NULL, 0, substr(n.markdown, 1, 80)
      FROM venue_notes n JOIN venues v ON v.owner_id = n.owner_id AND v.id = n.venue_id
      WHERE n.owner_id = ?1 AND n.deleted_at IS NOT NULL
    UNION ALL SELECT 'sessionNote', n.id, n.version, v.name, n.deleted_at, s.started_at, NULL, s.id, NULL, 0, substr(n.markdown, 1, 80)
      FROM session_notes n JOIN play_sessions s ON s.owner_id = n.owner_id AND s.id = n.session_id
      JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id
      WHERE n.owner_id = ?1 AND n.deleted_at IS NOT NULL
    ), trash AS (SELECT * FROM basic UNION ALL SELECT * FROM timed)
    SELECT * FROM trash WHERE ?2 IS NULL OR deletedAt < ?2 OR (deletedAt = ?2 AND (kind < ?3 OR (kind = ?3 AND id < ?4)))
      ORDER BY deletedAt DESC, kind DESC, id DESC LIMIT 51`,
    ownerId,
    key?.time ?? null,
    key?.kind ?? null,
    key?.id ?? null,
  );
  const items = rows.slice(0, 50).map((row): TrashItem => {
    const label =
      row.start !== null ? `${row.label} ${formatDateTime(row.start, timezone)}` : row.label;
    const item: TrashItem = {
      kind: row.kind,
      id: row.id,
      version: row.version,
      label: row.excerpt !== null ? `${label} / ${row.excerpt}` : label,
      deletedAt: row.deletedAt,
    };
    if (row.kind === "session" && row.start !== null) {
      item.session = { startedAt: row.start, endedAt: row.end };
    }
    if (row.kind === "encounter" && row.start !== null && row.sessionId !== null) {
      item.encounter = {
        sessionId: row.sessionId,
        joinedAt: row.start,
        leftAt: row.end,
        sessionEndedAt: row.sessionEndedAt,
        sessionDeleted: row.sessionDeleted !== 0,
      };
    }
    return item;
  });
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > 50 && last
        ? btoa(
            encodeURIComponent(
              JSON.stringify({ time: last.deletedAt, kind: last.kind, id: last.id }),
            ),
          )
        : null,
  };
}

async function write(operation: () => Promise<void>): Promise<void> {
  try {
    await operation();
  } catch (error) {
    if (violationOf(error)) {
      conflict(
        "The times overlap another record, or the same record already exists. Check the history.",
      );
    }
    throw error;
  }
}

export async function deleteRecord(
  ownerId: string,
  input: z.infer<typeof deleteSchema>,
): Promise<void> {
  const table = tables[input.kind];
  let assignment = "";
  if (input.kind === "session") {
    assignment = `, ended_at = coalesce(ended_at, ${now})`;
  }
  if (input.kind === "encounter") {
    assignment = `, left_at = CASE WHEN left_at IS NULL AND EXISTS (
    SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = encounters.session_id AND s.ended_at IS NULL AND s.deleted_at IS NULL
    ) THEN ${now} ELSE left_at END`;
  }
  await write(async () => {
    const changes = await run(
      `UPDATE ${table} SET deleted_at = ${now}, version = version + 1 ${assignment}
      WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL`,
      ownerId,
      input.id,
      input.expectedVersion,
    );
    if (!changes) {
      await rejectNoChange(table, ownerId, input.id);
    }
  });
}

export async function restoreRecord(
  ownerId: string,
  input: z.infer<typeof restoreSchema>,
): Promise<void> {
  const table = tables[input.kind];
  await write(async () => {
    let changes: number;
    if (input.kind === "session") {
      const row = await first<{ start: number; end: number | null }>(
        "SELECT started_at AS start, ended_at AS end FROM play_sessions WHERE owner_id = ?1 AND id = ?2",
        ownerId,
        input.id,
      );
      if (!row) {
        notFound();
      }
      const correction = input.correction ?? row;
      changes = await run(
        `UPDATE play_sessions SET deleted_at = NULL, started_at = ?4, ended_at = ?5, version = version + 1
        WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NOT NULL AND coalesce(?5, ?4) <= ${now}`,
        ownerId,
        input.id,
        input.expectedVersion,
        correction.start,
        correction.end,
      );
    } else if (input.kind === "encounter") {
      const row = await first<{ start: number; end: number | null }>(
        "SELECT joined_at AS start, left_at AS end FROM encounters WHERE owner_id = ?1 AND id = ?2",
        ownerId,
        input.id,
      );
      if (!row) {
        notFound();
      }
      const correction = input.correction ?? row;
      changes = await run(
        `UPDATE encounters SET deleted_at = NULL, joined_at = ?4, left_at = ?5, version = version + 1
        WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = encounters.session_id
          AND s.deleted_at IS NULL AND (s.ended_at IS NOT NULL OR ?5 IS NOT NULL OR ?6 = 1))
        AND EXISTS (SELECT 1 FROM players p WHERE p.owner_id = ?1 AND p.id = encounters.player_id AND p.deleted_at IS NULL)`,
        ownerId,
        input.id,
        input.expectedVersion,
        correction.start,
        correction.end,
        input.correction?.resume ? 1 : 0,
      );
    } else {
      changes = await run(
        `UPDATE ${table} SET deleted_at = NULL, version = version + 1 WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NOT NULL`,
        ownerId,
        input.id,
        input.expectedVersion,
      );
    }
    if (!changes) {
      await rejectNoChange(
        table,
        ownerId,
        input.id,
        "Check the version and where this restores to. Restore deleted players and sessions first, and to resume an encounter, say so and set the time.",
      );
    }
  });
}
