// サーバー専用。セッションと同卓履歴。
import { z } from "zod";
import type {
  addEncounterSchema,
  correctEncounterSchema,
  correctSessionSchema,
  finishSchema,
  joinSchema,
  leaveSchema,
  moveSeatSchema,
  setSeatsSchema,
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
import { playerLabel } from "../shared/player-label";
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

/** 進行中の卓で、その席に誰も座っていない（席数の内で、自分の席でもない）。`s` は play_sessions。 */
const seatFree = (seat: string) => `(${seat} <= s.seat_count AND ${seat} IS NOT s.self_seat
 AND NOT EXISTS (SELECT 1 FROM encounters o WHERE o.owner_id = s.owner_id AND o.session_id = s.id
 AND o.seat = ${seat} AND o.left_at IS NULL AND o.deleted_at IS NULL))`;
const SEAT_TAKEN =
  "That seat isn't available (it's taken or beyond the seat count). Check the latest table.";

/** 入卓の文に付ける席の条件。空きを確かめるのは進行中の卓への入卓だけで、履歴の追加（?6 が入卓時刻）は席番号をそのまま記録する。 */
const seatOk = (seat: string) => `(${seat} IS NULL OR ?6 IS NOT NULL OR ${seatFree(seat)})`;

async function seatAvailable(ownerId: string, sessionId: string, seat: number): Promise<boolean> {
  return (
    (await first(
      `SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = ?2 AND ${seatFree("?3")}`,
      ownerId,
      sessionId,
      seat,
    )) !== null
  );
}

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
        "The times or encounter conflict with another record, or it's already recorded. Check the latest history.",
      );
    }
    throw error;
  }
}

export async function getHome(ownerId: string): Promise<HomeData> {
  type CurrentSession = NonNullable<HomeData["current"]>["session"];
  type CurrentRow = Omit<TablePlayer, "summary" | "tagIds"> & {
    summaryId: string | null;
    summaryVersion: number | null;
    markdown: string | null;
  };
  const results = await batch<CurrentSession | CurrentRow | { playerId: string; tagId: string }>([
    stmt(
      `SELECT s.id, s.version, s.venue_id AS venueId, v.name AS venueName, s.started_at AS startedAt,
      s.seat_count AS seatCount, s.self_seat AS selfSeat FROM play_sessions s
      JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id
      WHERE s.owner_id = ?1 AND s.ended_at IS NULL AND s.deleted_at IS NULL`,
      ownerId,
    ),
    stmt(
      `SELECT c.player_id AS playerId, c.player_version AS playerVersion, c.name,
      c.encounter_id AS encounterId, c.encounter_version AS encounterVersion, c.clue, c.seat, c.joined_at AS joinedAt,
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
  const session = results[0]?.results.find((row): row is CurrentSession => "venueId" in row);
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
      seat: row.seat,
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
      conflict("This venue has been deleted");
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
  const seat = input.seat ?? null;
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
      SELECT s.owner_id, ?4, ?5 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = ?2 AND s.version = ?3
      AND s.deleted_at IS NULL AND (?6 IS NOT NULL OR s.ended_at IS NULL) AND ${seatOk("?7")}`,
          ownerId,
          sessionId,
          input.sessionVersion,
          input.player.id,
          input.player.name,
          joinedAt,
          seat,
        ),
      );
    }
    statements.push(
      stmt(
        `INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, left_at, clue, seat)
      SELECT s.owner_id, ?4, s.id, p.id, coalesce(?6, ${now}), ?7, ?8, ?9
      FROM play_sessions s JOIN players p ON p.owner_id = s.owner_id AND p.id = ?5
      WHERE s.owner_id = ?1 AND s.id = ?2 AND s.version = ?3 AND s.deleted_at IS NULL
      AND (?6 IS NOT NULL OR s.ended_at IS NULL) AND p.deleted_at IS NULL AND ${seatOk("?9")}`,
        ownerId,
        sessionId,
        input.sessionVersion,
        input.encounterId,
        input.player.id,
        joinedAt,
        leftAt,
        input.clue,
        seat,
      ),
    );
    const result = await batch(statements);
    if (!result.at(-1)?.meta.changes) {
      if (seat !== null && joinedAt === null && !(await seatAvailable(ownerId, sessionId, seat))) {
        conflict(SEAT_TAKEN);
      }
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

/**
 * 席を移る。「何時から何時まで何番席」を残すため、今の区間をその時刻で閉じ、同じ時刻から新しい席の区間を始める。
 * 席が未設定だった区間は、分けずにそのまま席を決める。
 */
export async function moveSeat(
  ownerId: string,
  input: z.infer<typeof moveSeatSchema>,
): Promise<void> {
  await requireRecord("play_sessions", ownerId, input.sessionId);
  await requireRecord("encounters", ownerId, input.encounterId);
  // 閉じる時刻と次の入卓時刻を揃え、この操作で閉じた区間だけを引き継ぐために、先にサーバー時刻を決める。
  const clock = await first<{ asOf: number }>(`SELECT ${now} AS asOf`);
  if (!clock) {
    throw new Error("Could not get the server time");
  }
  const open = `owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4
      AND left_at IS NULL AND deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = ?2
        AND s.ended_at IS NULL AND s.deleted_at IS NULL AND ${seatFree("?5")})`;
  await write(async () => {
    const result = await batch([
      stmt(
        `UPDATE encounters SET seat = ?5, version = version + 1 WHERE ${open} AND seat IS NULL`,
        ownerId,
        input.sessionId,
        input.encounterId,
        input.expectedVersion,
        input.seat,
      ),
      stmt(
        `UPDATE encounters SET left_at = ?6, version = version + 1 WHERE ${open} AND seat IS NOT NULL`,
        ownerId,
        input.sessionId,
        input.encounterId,
        input.expectedVersion,
        input.seat,
        clock.asOf,
      ),
      // 直前の文で閉じたときだけ（版が1つ進み、退卓がこの時刻）続きの区間を作る。
      stmt(
        `INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, clue, seat)
      SELECT owner_id, ?7, session_id, player_id, left_at, clue, ?5 FROM encounters
      WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4 + 1
      AND left_at = ?6 AND seat IS NOT NULL AND deleted_at IS NULL`,
        ownerId,
        input.sessionId,
        input.encounterId,
        input.expectedVersion,
        input.seat,
        clock.asOf,
        input.newEncounterId,
      ),
    ]);
    if (!result[0]?.meta.changes && !result[2]?.meta.changes) {
      if (!(await seatAvailable(ownerId, input.sessionId, input.seat))) {
        conflict(SEAT_TAKEN);
      }
      await rejectNoChange("encounters", ownerId, input.encounterId);
    }
  });
}

/** 卓の席数と自分の席を変える。座っている人がいる席は、減らす対象にも自分の席にもできない。 */
export async function setSeats(
  ownerId: string,
  input: z.infer<typeof setSeatsSchema>,
): Promise<void> {
  const live = `owner_id = ?1 AND id = ?2 AND version = ?3 AND ended_at IS NULL AND deleted_at IS NULL`;
  const changes = await run(
    `UPDATE play_sessions SET seat_count = ?4, self_seat = ?5, version = version + 1
    WHERE ${live} AND (?5 IS NULL OR ?5 <= ?4)
    AND NOT EXISTS (SELECT 1 FROM encounters o WHERE o.owner_id = ?1 AND o.session_id = ?2
      AND o.left_at IS NULL AND o.deleted_at IS NULL AND (o.seat > ?4 OR o.seat = ?5))`,
    ownerId,
    input.sessionId,
    input.expectedVersion,
    input.seatCount,
    input.selfSeat,
  );
  if (!changes) {
    if (
      await first(
        `SELECT 1 FROM play_sessions WHERE ${live}`,
        ownerId,
        input.sessionId,
        input.expectedVersion,
      )
    ) {
      conflict(
        "Someone is sitting in that seat. Move them or have them leave first, then try again.",
      );
    }
    await rejectNoChange("play_sessions", ownerId, input.sessionId);
  }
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
        conflict("The date and time can't be in the future");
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
      `UPDATE encounters SET session_id = ?6, player_id = ?8, joined_at = ?9, left_at = ?10, clue = ?11, seat = ?12, version = version + 1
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
      input.seat,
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
      conflict("Couldn't load more of the list. Reopen the list.");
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
    throw new Error("Could not get the server time");
  }
  const encounters = await all<Omit<EncounterRow, "notes">>(
    `SELECT e.id, e.version, e.session_id AS sessionId, v.name AS venueName,
    e.player_id AS playerId, p.name AS playerName, e.joined_at AS joinedAt, e.left_at AS leftAt,
    coalesce(e.left_at, s.ended_at) AS effectiveLeftAt, coalesce(e.left_at, s.ended_at, ?3) - e.joined_at AS durationMs, e.clue, e.seat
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
      ? playerLabel(row.playerName, row.playerId)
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
