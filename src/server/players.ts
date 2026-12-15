// サーバー専用。人物と人物タグの付与。
import { z } from "zod";
import { playerLabel } from "../shared/player-label";
import type {
  createPlayerSchema,
  createTableTagSchema,
  renamePlayerSchema,
  setTagSchema,
} from "../shared/schemas";
import type {
  EncounterRow,
  NoteListItem,
  Page,
  PlayerDetail,
  PlayerListItem,
  SummaryRef,
} from "../shared/types";
import { all, batch, first, run, stmt, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";
import { getHighlights, listTags } from "./settings";

function cursorKey(cursor?: string | null): { time: number | null; id: string } | null {
  if (!cursor) {
    return null;
  }
  try {
    return z
      .object({ time: z.number().nullable(), id: z.string() })
      .parse(JSON.parse(decodeURIComponent(atob(cursor))));
  } catch {
    return conflict("Invalid list cursor");
  }
}
async function tagIds(ownerId: string, playerId: string): Promise<Array<string>> {
  const rows = await all<{ id: string }>(
    `SELECT t.id FROM taggings g JOIN tags t ON t.owner_id=g.owner_id AND t.id=g.tag_id
    WHERE g.owner_id=?1 AND g.player_id=?2 AND t.deleted_at IS NULL ORDER BY t.id`,
    ownerId,
    playerId,
  );
  return rows.map((row) => row.id);
}

export async function listPlayers(
  ownerId: string,
  options: { cursor?: string | null; limit?: number },
): Promise<Page<PlayerListItem>> {
  const key = cursorKey(options.cursor);
  const limit = options.limit ?? 50;
  const rows = await all<{
    id: string;
    version: number;
    name: string | null;
    venueName: string | null;
    joinedAt: number | null;
    clue: string | null;
  }>(
    `SELECT p.id,p.version,p.name,v.name AS venueName,e.joined_at AS joinedAt,e.clue
     FROM players p LEFT JOIN encounters e ON e.owner_id=p.owner_id AND e.id=(
       SELECT x.id FROM encounters x JOIN play_sessions s ON s.owner_id=x.owner_id AND s.id=x.session_id
       WHERE x.owner_id=p.owner_id AND x.player_id=p.id AND x.deleted_at IS NULL AND s.deleted_at IS NULL
       ORDER BY x.joined_at DESC,x.id DESC LIMIT 1)
     LEFT JOIN play_sessions s ON s.owner_id=e.owner_id AND s.id=e.session_id
     LEFT JOIN venues v ON v.owner_id=s.owner_id AND v.id=s.venue_id
     WHERE p.owner_id=?1 AND p.deleted_at IS NULL
     AND (?3 IS NULL
       OR (?4 IS NULL AND e.joined_at IS NULL AND p.id<?3)
       OR (?4 IS NOT NULL AND (e.joined_at<?4 OR e.joined_at IS NULL OR (e.joined_at=?4 AND p.id<?3))))
     ORDER BY e.joined_at DESC,p.id DESC LIMIT ?2`,
    ownerId,
    limit + 1,
    key?.id ?? null,
    key?.time ?? null,
  );
  const items = rows.slice(0, limit);
  const attached = items.length
    ? await all<{ playerId: string; tagId: string }>(
        `SELECT g.player_id AS playerId,g.tag_id AS tagId FROM taggings g
    JOIN tags t ON t.owner_id=g.owner_id AND t.id=g.tag_id WHERE g.owner_id=?1 AND t.deleted_at IS NULL
    AND g.player_id IN (SELECT value FROM json_each(?2)) ORDER BY g.tag_id`,
        ownerId,
        JSON.stringify(items.map((row) => row.id)),
      )
    : [];
  const last = items.at(-1);
  const byPlayer = new Map<string, Array<string>>();
  for (const row of attached) {
    const ids = byPlayer.get(row.playerId);
    if (ids) {
      ids.push(row.tagId);
    } else {
      byPlayer.set(row.playerId, [row.tagId]);
    }
  }
  return {
    items: items.map((row) => ({
      id: row.id,
      version: row.version,
      name: row.name,
      tagIds: byPlayer.get(row.id) ?? [],
      last:
        row.joinedAt === null
          ? null
          : { venueName: row.venueName ?? "Venue", joinedAt: row.joinedAt, clue: row.clue },
    })),
    nextCursor:
      rows.length > limit && last
        ? btoa(encodeURIComponent(JSON.stringify({ time: last.joinedAt, id: last.id })))
        : null,
  };
}

type ObservationRow = {
  id: string;
  version: number;
  markdown: string;
  encounterId: string | null;
  observedAt: number | null;
  createdAt: number;
  updatedAt: number;
};
const observationSelect =
  "SELECT id,version,markdown,encounter_id AS encounterId,observed_at AS observedAt,created_at AS createdAt,updated_at AS updatedAt FROM notes";
function observation(row: ObservationRow, playerId: string, label: string): NoteListItem {
  return {
    id: row.id,
    version: row.version,
    target: { kind: "observation", targetId: playerId, encounterId: row.encounterId },
    targetLabel: label,
    excerpt: row.markdown.slice(0, 80),
    observedAt: row.observedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
export async function getPlayerDetail(
  ownerId: string,
  playerId: string,
  options: { tab: "observations" | "encounters"; cursor: string | null; timezone: string },
): Promise<PlayerDetail> {
  const player = await first<{ id: string; version: number; name: string | null }>(
    "SELECT id,version,name FROM players WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
    ownerId,
    playerId,
  );
  if (!player) {
    return notFound();
  }
  const [tags, attached, summary, totals, highlights] = await Promise.all([
    listTags(ownerId),
    tagIds(ownerId, playerId),
    first<SummaryRef>(
      "SELECT id,version,markdown FROM notes WHERE owner_id=?1 AND player_id=?2 AND is_summary=1 AND deleted_at IS NULL",
      ownerId,
      playerId,
    ),
    first<{ totalMs: number | null; sessionCount: number | null; asOf: number }>(
      `SELECT t.total_ms AS totalMs,t.session_count AS sessionCount,CAST(unixepoch('subsec')*1000 AS INTEGER) AS asOf
      FROM profiles p LEFT JOIN v_player_totals t ON t.owner_id=p.owner_id AND t.player_id=?2 WHERE p.owner_id=?1`,
      ownerId,
      playerId,
    ),
    getHighlights(ownerId, "player"),
  ]);
  const label = playerLabel(player.name, playerId);
  const key = cursorKey(options.cursor);
  if (key && key.time === null) {
    conflict("Invalid list cursor");
  }
  const observations: Array<NoteListItem> = [];
  let encounters: Array<EncounterRow> = [];
  let nextCursor: string | null = null;
  if (options.tab === "observations") {
    const rows = await all<ObservationRow>(
      `${observationSelect} WHERE owner_id=?1 AND player_id=?2 AND is_summary=0 AND deleted_at IS NULL
       AND (?3 IS NULL OR created_at<?3 OR (created_at=?3 AND id<?4))
       ORDER BY created_at DESC,id DESC LIMIT 51`,
      ownerId,
      playerId,
      key?.time ?? null,
      key?.id ?? null,
    );
    observations.push(...rows.slice(0, 50).map((row) => observation(row, playerId, label)));
    const last = observations.at(-1);
    if (rows.length > 50 && last) {
      nextCursor = btoa(encodeURIComponent(JSON.stringify({ time: last.createdAt, id: last.id })));
    }
  } else {
    const rows = await all<Omit<EncounterRow, "notes">>(
      `SELECT e.id,e.version,e.session_id AS sessionId,v.name AS venueName,e.player_id AS playerId,
      p.name AS playerName,e.joined_at AS joinedAt,e.left_at AS leftAt,coalesce(e.left_at,s.ended_at) AS effectiveLeftAt,
      coalesce(e.left_at,s.ended_at,?5)-e.joined_at AS durationMs,e.clue,e.seat
      FROM encounters e JOIN play_sessions s ON s.owner_id=e.owner_id AND s.id=e.session_id
      JOIN venues v ON v.owner_id=s.owner_id AND v.id=s.venue_id JOIN players p ON p.owner_id=e.owner_id AND p.id=e.player_id
      WHERE e.owner_id=?1 AND e.player_id=?2 AND e.deleted_at IS NULL AND s.deleted_at IS NULL
      AND (?3 IS NULL OR e.joined_at<?3 OR (e.joined_at=?3 AND e.id<?4))
      ORDER BY e.joined_at DESC,e.id DESC LIMIT 51`,
      ownerId,
      playerId,
      key?.time ?? null,
      key?.id ?? null,
      totals?.asOf ?? Date.now(),
    );
    const page = rows.slice(0, 50);
    const last = page.at(-1);
    if (rows.length > 50 && last) {
      nextCursor = btoa(encodeURIComponent(JSON.stringify({ time: last.joinedAt, id: last.id })));
    }
    const notes = page.length
      ? await all<ObservationRow>(
          `${observationSelect} WHERE owner_id=?1 AND deleted_at IS NULL AND encounter_id IN (SELECT value FROM json_each(?2)) ORDER BY created_at DESC,id DESC`,
          ownerId,
          JSON.stringify(page.map((row) => row.id)),
        )
      : [];
    const byEncounter = new Map<string, Array<NoteListItem>>();
    for (const row of notes) {
      if (!row.encounterId) {
        continue;
      }
      const item = observation(row, playerId, label);
      const list = byEncounter.get(row.encounterId);
      if (list) {
        list.push(item);
      } else {
        byEncounter.set(row.encounterId, [item]);
      }
    }
    encounters = page.map((row) => ({ ...row, notes: byEncounter.get(row.id) ?? [] }));
  }
  return {
    player,
    tags,
    tagIds: attached,
    summary,
    totalMs: totals?.totalMs ?? null,
    sessionCount: totals?.sessionCount ?? null,
    asOf: totals?.asOf ?? Date.now(),
    tab: options.tab,
    observations,
    encounters,
    nextCursor,
    highlights,
  };
}
export async function createPlayer(
  ownerId: string,
  input: z.infer<typeof createPlayerSchema>,
): Promise<void> {
  try {
    await run(
      "INSERT INTO players(owner_id,id,name) VALUES(?1,?2,?3)",
      ownerId,
      input.id,
      input.name,
    );
  } catch (error) {
    if (violationOf(error) === "unique") {
      conflict("A player with the same ID already exists");
    }
    throw error;
  }
}
export async function renamePlayer(
  ownerId: string,
  playerId: string,
  input: z.infer<typeof renamePlayerSchema>,
): Promise<void> {
  if (
    (await run(
      "UPDATE players SET name=?4,version=version+1 WHERE owner_id=?1 AND id=?2 AND version=?3 AND deleted_at IS NULL",
      ownerId,
      playerId,
      input.expectedVersion,
      input.name,
    )) === 0
  ) {
    await rejectNoChange("players", ownerId, playerId);
  }
}
export async function setTag(
  ownerId: string,
  playerId: string,
  input: z.infer<typeof setTagSchema>,
): Promise<void> {
  if (
    !(await first(
      "SELECT 1 FROM players WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
      ownerId,
      playerId,
    ))
  ) {
    notFound();
  }
  if (
    !(await first(
      "SELECT 1 FROM tags WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
      ownerId,
      input.tagId,
    ))
  ) {
    notFound();
  }
  if (input.attached) {
    // 同じ指定の再送は成功。本人・有効状態は書き込み時にも確認する。
    const changes = await run(
      `INSERT INTO taggings(owner_id,player_id,tag_id)
      SELECT p.owner_id,p.id,t.id FROM players p JOIN tags t ON t.owner_id=p.owner_id AND t.id=?3
      WHERE p.owner_id=?1 AND p.id=?2 AND p.deleted_at IS NULL AND t.deleted_at IS NULL
      ON CONFLICT(owner_id,player_id,tag_id) DO UPDATE SET tag_id=excluded.tag_id`,
      ownerId,
      playerId,
      input.tagId,
    );
    if (changes === 0) {
      conflict("The player or tag has changed");
    }
  } else {
    await run(
      "DELETE FROM taggings WHERE owner_id=?1 AND player_id=?2 AND tag_id=?3",
      ownerId,
      playerId,
      input.tagId,
    );
  }
}

/** タグを作り、そのまま人物に付ける。人物がいなければタグも作らない。 */
export async function createTagForPlayer(
  ownerId: string,
  input: z.infer<typeof createTableTagSchema>,
): Promise<void> {
  const player = "SELECT 1 FROM players WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL";
  let created: number;
  try {
    const results = await batch([
      stmt(
        `INSERT INTO tags(owner_id,id,name,category,color)
        SELECT ?1,?3,?4,?5,?6 WHERE EXISTS (${player})`,
        ownerId,
        input.playerId,
        input.id,
        input.name,
        input.category,
        input.color,
      ),
      // 1文目が0件なら、同じ条件でこちらも0件になる。
      stmt(
        `INSERT INTO taggings(owner_id,player_id,tag_id)
        SELECT ?1,?2,?3 WHERE EXISTS (${player})`,
        ownerId,
        input.playerId,
        input.id,
      ),
    ]);
    created = results[0]?.meta.changes ?? 0;
  } catch (error) {
    if (violationOf(error) === "unique") {
      conflict("A tag with the same ID already exists");
    }
    throw error;
  }
  if (created === 0) {
    notFound();
  }
}
