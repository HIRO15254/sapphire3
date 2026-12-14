// サーバー専用。セッションと同卓履歴。
import { z } from "zod";
import type {
  addEncounterSchema,
  correctEncounterSchema,
  correctSessionSchema,
  finishSchema,
  joinSchema,
  leaveSchema,
  startSchema,
} from "../shared/schemas";
import type {
  EncounterRow,
  HomeData,
  NoteListItem,
  Page,
  SessionDetail,
  SessionSummary,
  TablePlayer,
} from "../shared/types";
import { formatDateTime } from "../shared/time";
import { all, batch, first, run, stmt, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";
import { listPlayers } from "./players";
import { getHighlights, listTags } from "./settings";
import { listVenues } from "./venues";

const now = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
const sessionSelect = `SELECT s.id, s.version, s.venue_id AS venueId, v.name AS venueName,
 s.started_at AS startedAt, s.ended_at AS endedAt FROM play_sessions s
 JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id`;

async function requireRecord(
  table: "play_sessions" | "players" | "venues" | "encounters",
  ownerId: string,
  id: string,
) {
  if (!(await first(`SELECT 1 FROM ${table} WHERE owner_id = ?1 AND id = ?2`, ownerId, id))) {
    notFound();
  }
}

async function write(operation: () => Promise<void>): Promise<void> {
  try {
    await operation();
  } catch (error) {
    if (violationOf(error)) {
      conflict(
        "時刻や同卓区間が他の記録と矛盾するか、既に登録されています。最新の履歴を確認してください",
      );
    }
    throw error;
  }
}

export async function getHome(ownerId: string): Promise<HomeData> {
  type CurrentRow = Omit<TablePlayer, "summary" | "tagIds"> & {
    summaryId: string | null;
    summaryVersion: number | null;
    markdown: string | null;
  };
  const results = await batch<SessionSummary | CurrentRow | { playerId: string; tagId: string }>([
    stmt(
      `${sessionSelect} WHERE s.owner_id = ?1 AND s.ended_at IS NULL AND s.deleted_at IS NULL`,
      ownerId,
    ),
    stmt(
      `SELECT c.player_id AS playerId, c.player_version AS playerVersion, c.name,
      c.encounter_id AS encounterId, c.encounter_version AS encounterVersion, c.clue, c.joined_at AS joinedAt,
      c.summary_id AS summaryId, c.summary_version AS summaryVersion, c.summary AS markdown,
      t.total_ms AS totalMs, t.session_count AS sessionCount, ${now} AS asOf
      FROM v_current_players c JOIN v_player_totals t ON t.owner_id = c.owner_id AND t.player_id = c.player_id
      WHERE c.owner_id = ?1 ORDER BY c.joined_at, c.encounter_id`,
      ownerId,
    ),
    stmt(
      `SELECT c.player_id AS playerId, g.tag_id AS tagId FROM v_current_players c
      JOIN taggings g ON g.owner_id = c.owner_id AND g.player_id = c.player_id
      JOIN tags t ON t.owner_id = g.owner_id AND t.id = g.tag_id
      WHERE c.owner_id = ?1 AND t.deleted_at IS NULL ORDER BY g.tag_id`,
      ownerId,
    ),
  ]);
  const session = results[0]?.results.find((row): row is SessionSummary => "venueId" in row);
  if (!session) {
    return {
      current: null,
      venues: await listVenues(ownerId),
      tags: [],
      highlights: { scope: "player", version: null, highlights: [] },
      candidates: [],
    };
  }
  const players = (results[1]?.results ?? [])
    .filter((row): row is CurrentRow => "encounterId" in row)
    .map((row): TablePlayer => ({
      playerId: row.playerId,
      playerVersion: row.playerVersion,
      name: row.name,
      encounterId: row.encounterId,
      encounterVersion: row.encounterVersion,
      clue: row.clue,
      joinedAt: row.joinedAt,
      totalMs: row.totalMs,
      sessionCount: row.sessionCount,
      asOf: row.asOf,
      summary:
        row.summaryId !== null && row.summaryVersion !== null && row.markdown !== null
          ? { id: row.summaryId, version: row.summaryVersion, markdown: row.markdown }
          : null,
      tagIds: (results[2]?.results ?? [])
        .filter(
          (tag): tag is { playerId: string; tagId: string } =>
            "tagId" in tag && tag.playerId === row.playerId,
        )
        .map((tag) => tag.tagId),
    }));
  const [tags, highlights, candidates] = await Promise.all([
    listTags(ownerId),
    getHighlights(ownerId, "player"),
    listPlayers(ownerId, { limit: 200 }),
  ]);
  return {
    current: { session, players },
    venues: [],
    tags,
    highlights,
    candidates: candidates.items,
  };
}

export async function startSession(
  ownerId: string,
  input: z.infer<typeof startSchema>,
): Promise<void> {
  await requireRecord("venues", ownerId, input.venueId);
  await write(async () => {
    const changes = await run(
      `INSERT INTO play_sessions (owner_id, id, venue_id)
      SELECT owner_id, ?2, id FROM venues WHERE owner_id = ?1 AND id = ?3 AND deleted_at IS NULL`,
      ownerId,
      input.sessionId,
      input.venueId,
    );
    if (!changes) {
      conflict("この店舗は削除されています");
    }
  });
}

async function insertEncounter(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof addEncounterSchema> | z.infer<typeof joinSchema>,
  joinedAt: number | null,
  leftAt: number | null,
): Promise<void> {
  await requireRecord("play_sessions", ownerId, sessionId);
  if (input.player.kind === "existing") {
    await requireRecord("players", ownerId, input.player.id);
  }
  await write(async () => {
    const statements = [];
    if (input.player.kind === "new") {
      statements.push(
        stmt(
          `INSERT INTO players (owner_id, id, name)
      SELECT owner_id, ?4, ?5 FROM play_sessions WHERE owner_id = ?1 AND id = ?2 AND version = ?3
      AND deleted_at IS NULL AND (?6 IS NOT NULL OR ended_at IS NULL)`,
          ownerId,
          sessionId,
          input.sessionVersion,
          input.player.id,
          input.player.name,
          joinedAt,
        ),
      );
    }
    statements.push(
      stmt(
        `INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, left_at, clue)
      SELECT s.owner_id, ?4, s.id, p.id, coalesce(?6, ${now}), ?7, ?8
      FROM play_sessions s JOIN players p ON p.owner_id = s.owner_id AND p.id = ?5
      WHERE s.owner_id = ?1 AND s.id = ?2 AND s.version = ?3 AND s.deleted_at IS NULL
      AND (?6 IS NOT NULL OR s.ended_at IS NULL) AND p.deleted_at IS NULL`,
        ownerId,
        sessionId,
        input.sessionVersion,
        input.encounterId,
        input.player.id,
        joinedAt,
        leftAt,
        input.clue,
      ),
    );
    const result = await batch(statements);
    if (!result.at(-1)?.meta.changes) {
      await rejectNoChange("play_sessions", ownerId, sessionId);
    }
  });
}

export async function joinTable(ownerId: string, input: z.infer<typeof joinSchema>): Promise<void> {
  await insertEncounter(ownerId, input.sessionId, input, null, null);
}
export async function addEncounter(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof addEncounterSchema>,
): Promise<void> {
  await insertEncounter(ownerId, sessionId, input, input.joinedAt, input.leftAt);
}
export async function leaveTable(
  ownerId: string,
  input: z.infer<typeof leaveSchema>,
): Promise<void> {
  await requireRecord("play_sessions", ownerId, input.sessionId);
  await write(async () => {
    const changes = await run(
      `UPDATE encounters SET left_at = ${now}, version = version + 1
      WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4 AND left_at IS NULL AND deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?2 AND ended_at IS NULL AND deleted_at IS NULL)`,
      ownerId,
      input.sessionId,
      input.encounterId,
      input.expectedVersion,
    );
    if (!changes) {
      await rejectNoChange("encounters", ownerId, input.encounterId);
    }
  });
}
export async function finishSession(
  ownerId: string,
  input: z.infer<typeof finishSchema>,
): Promise<void> {
  await write(async () => {
    const changes = await run(
      `UPDATE play_sessions SET ended_at = coalesce(?4, ${now}), version = version + 1
      WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND ended_at IS NULL AND deleted_at IS NULL
      AND (?4 IS NULL OR ?4 BETWEEN started_at AND ${now})`,
      ownerId,
      input.sessionId,
      input.expectedVersion,
      input.endedAt ?? null,
    );
    if (!changes) {
      await rejectNoChange("play_sessions", ownerId, input.sessionId);
    }
  });
}
export async function correctSession(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof correctSessionSchema>,
): Promise<void> {
  await requireRecord("play_sessions", ownerId, sessionId);
  await requireRecord("venues", ownerId, input.venueId);
  await write(async () => {
    const changes = await run(
      `UPDATE play_sessions SET venue_id = ?4, started_at = ?5, ended_at = ?6, version = version + 1
      WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL
      AND (venue_id = ?4 OR EXISTS (SELECT 1 FROM venues WHERE owner_id = ?1 AND id = ?4 AND deleted_at IS NULL))
      AND coalesce(?6, ?5) <= ${now}`,
      ownerId,
      sessionId,
      input.expectedVersion,
      input.venueId,
      input.startedAt,
      input.endedAt,
    );
    if (!changes) {
      // 版の不一致と区別して伝える（判定そのものは上の SQL がサーバー時刻で行う）。
      if ((input.endedAt ?? input.startedAt) > Date.now()) {
        conflict("未来の日時は指定できません");
      }
      await rejectNoChange("play_sessions", ownerId, sessionId);
    }
  });
}

export async function correctEncounter(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof correctEncounterSchema>,
): Promise<void> {
  await requireRecord("encounters", ownerId, input.encounterId);
  await requireRecord("play_sessions", ownerId, sessionId);
  await requireRecord("players", ownerId, input.playerId);
  const destination = input.destination ?? { sessionId, version: input.sessionVersion };
  await requireRecord("play_sessions", ownerId, destination.sessionId);
  await write(async () => {
    const changes = await run(
      `UPDATE encounters SET session_id = ?6, player_id = ?8, joined_at = ?9, left_at = ?10, clue = ?11, version = version + 1
      WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND session_id = ?4 AND deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?4 AND version = ?5 AND deleted_at IS NULL)
      AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?6 AND version = ?7 AND deleted_at IS NULL)
      AND EXISTS (SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?8 AND deleted_at IS NULL)`,
      ownerId,
      input.encounterId,
      input.expectedVersion,
      sessionId,
      input.sessionVersion,
      destination.sessionId,
      destination.version,
      input.playerId,
      input.joinedAt,
      input.leftAt,
      input.clue,
    );
    if (!changes) {
      await rejectNoChange("encounters", ownerId, input.encounterId);
    }
  });
}

export async function listSessions(
  ownerId: string,
  cursor: string | null,
): Promise<Page<SessionSummary>> {
  let key: { time: number; id: string } | null = null;
  if (cursor) {
    try {
      key = z
        .object({ time: z.number(), id: z.string() })
        .parse(JSON.parse(decodeURIComponent(atob(cursor))));
    } catch {
      conflict("一覧の続きを取得できません。一覧を開き直してください");
    }
  }
  const rows = await all<SessionSummary>(
    `${sessionSelect} WHERE s.owner_id = ?1 AND s.deleted_at IS NULL
    AND (?2 IS NULL OR s.started_at < ?2 OR (s.started_at = ?2 AND s.id < ?3)) ORDER BY s.started_at DESC, s.id DESC LIMIT 51`,
    ownerId,
    key?.time ?? null,
    key?.id ?? null,
  );
  const items = rows.slice(0, 50);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > 50 && last
        ? btoa(encodeURIComponent(JSON.stringify({ time: last.startedAt, id: last.id })))
        : null,
  };
}

export async function getSessionDetail(
  ownerId: string,
  sessionId: string,
  timezone: string,
): Promise<SessionDetail> {
  const session = await first<SessionSummary>(
    `${sessionSelect} WHERE s.owner_id = ?1 AND s.id = ?2 AND s.deleted_at IS NULL`,
    ownerId,
    sessionId,
  );
  if (!session) {
    notFound();
  }
  const clock = await first<{ asOf: number }>(
    `SELECT ${now} AS asOf WHERE ?1 IS NOT NULL`,
    ownerId,
  );
  if (!clock) {
    throw new Error("サーバー時刻を取得できません");
  }
  const encounters = await all<Omit<EncounterRow, "notes">>(
    `SELECT e.id, e.version, e.session_id AS sessionId, v.name AS venueName,
    e.player_id AS playerId, p.name AS playerName, e.joined_at AS joinedAt, e.left_at AS leftAt,
    coalesce(e.left_at, s.ended_at) AS effectiveLeftAt, coalesce(e.left_at, s.ended_at, ?3) - e.joined_at AS durationMs, e.clue
    FROM encounters e JOIN play_sessions s ON s.owner_id = e.owner_id AND s.id = e.session_id
    JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id
    JOIN players p ON p.owner_id = e.owner_id AND p.id = e.player_id
    WHERE e.owner_id = ?1 AND e.session_id = ?2 AND e.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY e.joined_at, e.id`,
    ownerId,
    sessionId,
    clock.asOf,
  );
  type NoteRow = {
    id: string;
    version: number;
    playerId: string | null;
    playerName: string | null;
    encounterId: string | null;
    clue: string | null;
    excerpt: string;
    observedAt: number | null;
    createdAt: number;
    updatedAt: number;
  };
  const rows = await all<NoteRow>(
    `SELECT n.id, n.version, n.player_id AS playerId, p.name AS playerName, n.encounter_id AS encounterId,
    e.clue, substr(n.markdown, 1, 80) AS excerpt, n.observed_at AS observedAt, n.created_at AS createdAt, n.updated_at AS updatedAt
    FROM notes n LEFT JOIN encounters e ON e.owner_id = n.owner_id AND e.id = n.encounter_id
    LEFT JOIN players p ON p.owner_id = n.owner_id AND p.id = n.player_id
    WHERE n.owner_id = ?1 AND n.deleted_at IS NULL AND (n.session_id = ?2 OR e.session_id = ?2)
    ORDER BY n.updated_at DESC, n.id DESC`,
    ownerId,
    sessionId,
  );
  const noteItem = (row: NoteRow): NoteListItem => ({
    id: row.id,
    version: row.version,
    target: row.playerId
      ? { kind: "observation", targetId: row.playerId, encounterId: row.encounterId }
      : { kind: "session", targetId: sessionId },
    targetLabel: row.playerId
      ? (row.playerName ?? row.clue ?? "仮登録")
      : `${session.venueName} ${formatDateTime(session.startedAt, timezone)}`,
    excerpt: row.excerpt,
    observedAt: row.observedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
  const [venues, candidates, otherSessions] = await Promise.all([
    listVenues(ownerId),
    listPlayers(ownerId, { limit: 200 }),
    all<SessionSummary>(
      `${sessionSelect} WHERE s.owner_id = ?1 AND s.deleted_at IS NULL AND s.id <> ?2 ORDER BY s.started_at DESC, s.id DESC LIMIT 50`,
      ownerId,
      sessionId,
    ),
  ]);
  return {
    session,
    encounters: encounters.map((encounter) => ({
      ...encounter,
      notes: rows.filter((row) => row.encounterId === encounter.id).map(noteItem),
    })),
    notes: rows.filter((row) => row.playerId === null).map(noteItem),
    asOf: clock.asOf,
    venues,
    candidates: candidates.items,
    otherSessions,
  };
}
