// サーバー専用。メモと閲覧用の過去版。
import { z } from "zod";
import type { createNoteSchema, NoteSaved, saveNoteSchema } from "../shared/schemas";
import { playerLabel } from "../shared/player-label";
import { formatDateTime } from "../shared/time";
import type {
  EncounterChoice,
  HighlightSettings,
  NoteDetail,
  NoteKind,
  NoteListItem,
  NoteTarget,
  Page,
} from "../shared/types";
import { all, batch, first, stmt, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";
import { getHighlights } from "./settings";

export type NoteEditorContext = {
  targetLabel: string;
  highlights: HighlightSettings;
  encounterChoices: Array<EncounterChoice>;
};

type NoteRow = {
  id: string;
  version: number;
  player_id: string | null;
  venue_id: string | null;
  session_id: string | null;
  is_summary: number;
  encounter_id: string | null;
  markdown: string;
  observed_at: number | null;
  created_at: number;
  updated_at: number;
  player_name: string | null;
  venue_name: string | null;
  started_at: number | null;
};
const noteSelect = `SELECT n.*, p.name AS player_name, coalesce(v.name, sv.name) AS venue_name,
  s.started_at
  FROM notes n LEFT JOIN players p ON p.owner_id=n.owner_id AND p.id=n.player_id
  LEFT JOIN venues v ON v.owner_id=n.owner_id AND v.id=n.venue_id
  LEFT JOIN play_sessions s ON s.owner_id=n.owner_id AND s.id=n.session_id
  LEFT JOIN venues sv ON sv.owner_id=s.owner_id AND sv.id=s.venue_id`;

function cursorKey(cursor: string | null): { time: number; id: string } | null {
  if (!cursor) {
    return null;
  }
  try {
    return z
      .object({ time: z.number(), id: z.string() })
      .parse(JSON.parse(decodeURIComponent(atob(cursor))));
  } catch {
    return conflict("Invalid list cursor");
  }
}
function detail(row: NoteRow, timezone: string): NoteDetail {
  const kind = row.player_id
    ? row.is_summary
      ? "summary"
      : "observation"
    : row.venue_id
      ? "venue"
      : "session";
  const targetId = row.player_id ?? row.venue_id ?? row.session_id;
  if (!targetId) {
    return notFound();
  }
  const target: NoteTarget = { kind, targetId };
  if (kind === "observation") {
    target.encounterId = row.encounter_id;
  }
  return {
    id: row.id,
    version: row.version,
    target,
    targetLabel: row.player_id
      ? playerLabel(row.player_name, row.player_id)
      : row.venue_id
        ? (row.venue_name ?? "Venue")
        : `${row.venue_name} ${formatDateTime(row.started_at ?? 0, timezone)}`,
    excerpt: row.markdown.slice(0, 80),
    markdown: row.markdown,
    observedAt: row.observed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
async function choices(
  ownerId: string,
  playerId: string,
  timezone: string,
): Promise<Array<EncounterChoice>> {
  const rows = await all<{ id: string; name: string; joined_at: number }>(
    `SELECT e.id, v.name, e.joined_at FROM encounters e
     JOIN play_sessions s ON s.owner_id=e.owner_id AND s.id=e.session_id
     JOIN venues v ON v.owner_id=s.owner_id AND v.id=s.venue_id
     JOIN players p ON p.owner_id=e.owner_id AND p.id=e.player_id
     WHERE e.owner_id=?1 AND e.player_id=?2 AND e.deleted_at IS NULL AND s.deleted_at IS NULL
     AND p.deleted_at IS NULL ORDER BY e.joined_at DESC, e.id DESC LIMIT 50`,
    ownerId,
    playerId,
  );
  return rows.map((row) => ({
    id: row.id,
    label: `${row.name} ${formatDateTime(row.joined_at, timezone)}`,
  }));
}
function scopeOf(target: NoteTarget) {
  return target.kind === "summary" || target.kind === "observation" ? "player" : target.kind;
}

export async function listNotes(
  ownerId: string,
  cursor: string | null,
  timezone: string,
): Promise<Page<NoteListItem>> {
  const key = cursorKey(cursor);
  const rows = await all<NoteRow>(
    `${noteSelect} WHERE n.owner_id=?1 AND n.deleted_at IS NULL
     AND (?2 IS NULL OR n.updated_at<?2 OR (n.updated_at=?2 AND n.id<?3))
     ORDER BY n.updated_at DESC, n.id DESC LIMIT 51`,
    ownerId,
    key?.time ?? null,
    key?.id ?? null,
  );
  const last = rows[49];
  return {
    items: rows.slice(0, 50).map((row) => {
      const { markdown: _markdown, ...item } = detail(row, timezone);
      return item;
    }),
    nextCursor:
      rows.length > 50 && last
        ? btoa(encodeURIComponent(JSON.stringify({ time: last.updated_at, id: last.id })))
        : null,
  };
}

export async function getNewNoteContext(
  ownerId: string,
  target: NoteTarget,
  timezone: string,
): Promise<NoteEditorContext> {
  const scope = scopeOf(target);
  let label: string;
  if (scope === "player") {
    const player = await first<{ name: string | null }>(
      "SELECT name FROM players WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
      ownerId,
      target.targetId,
    );
    if (!player) {
      return notFound("The player to save to was not found");
    }
    label = playerLabel(player.name, target.targetId);
    if (
      target.encounterId &&
      !(await first(
        `SELECT 1 FROM encounters e JOIN play_sessions s ON s.owner_id=e.owner_id AND s.id=e.session_id
      WHERE e.owner_id=?1 AND e.id=?2 AND e.player_id=?3 AND e.deleted_at IS NULL AND s.deleted_at IS NULL`,
        ownerId,
        target.encounterId,
        target.targetId,
      ))
    ) {
      notFound("Encounter not found");
    }
  } else if (scope === "venue") {
    const venue = await first<{ name: string }>(
      "SELECT name FROM venues WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
      ownerId,
      target.targetId,
    );
    if (!venue) {
      return notFound();
    }
    label = venue.name;
  } else {
    const session = await first<{ name: string; started_at: number }>(
      `SELECT v.name, s.started_at FROM play_sessions s JOIN venues v ON v.owner_id=s.owner_id AND v.id=s.venue_id WHERE s.owner_id=?1 AND s.id=?2 AND s.deleted_at IS NULL`,
      ownerId,
      target.targetId,
    );
    if (!session) {
      return notFound();
    }
    label = `${session.name} ${formatDateTime(session.started_at, timezone)}`;
  }
  return {
    targetLabel: label,
    highlights: await getHighlights(ownerId, scope),
    encounterChoices:
      target.kind === "observation" ? await choices(ownerId, target.targetId, timezone) : [],
  };
}

export async function getNote(
  ownerId: string,
  noteId: string,
  timezone: string,
  playerId?: string | null,
): Promise<{ note: NoteDetail } & NoteEditorContext> {
  const row = await first<NoteRow>(
    `${noteSelect} WHERE n.owner_id=?1 AND n.id=?2 AND n.deleted_at IS NULL`,
    ownerId,
    noteId,
  );
  if (!row) {
    return notFound();
  }
  const note = detail(row, timezone);
  return {
    note,
    targetLabel: note.targetLabel,
    highlights: await getHighlights(ownerId, scopeOf(note.target)),
    encounterChoices:
      note.target.kind === "observation"
        ? await choices(ownerId, playerId ?? note.target.targetId, timezone)
        : [],
  };
}

export async function getNoteHistory(
  ownerId: string,
  noteId: string,
  options: { cursor: string | null; version: number | null; timezone: string },
): Promise<{
  note: { id: string; kind: NoteKind; targetLabel: string; version: number; updatedAt: number };
  versions: Page<{ version: number; savedAt: number }>;
  selected: { version: number; markdown: string; savedAt: number } | null;
  highlights: HighlightSettings;
}> {
  const { note, highlights } = await getNote(ownerId, noteId, options.timezone);
  let key: { version: number } | null = null;
  if (options.cursor) {
    try {
      key = z
        .object({ version: z.number().int().positive() })
        .parse(JSON.parse(decodeURIComponent(atob(options.cursor))));
    } catch {
      conflict("Invalid list cursor");
    }
  }
  const versions = await all<{ version: number; savedAt: number }>(
    "SELECT version, saved_at AS savedAt FROM note_history WHERE owner_id=?1 AND note_id=?2 AND (?3 IS NULL OR version<?3) ORDER BY version DESC LIMIT 51",
    ownerId,
    noteId,
    key?.version ?? null,
  );
  const last = versions[49];
  const selected =
    options.version === null
      ? null
      : await first<{ version: number; markdown: string; savedAt: number }>(
          "SELECT version, markdown, saved_at AS savedAt FROM note_history WHERE owner_id=?1 AND note_id=?2 AND version=?3",
          ownerId,
          noteId,
          options.version,
        );
  if (options.version !== null && !selected) {
    notFound("That version was not found");
  }
  return {
    note: {
      id: note.id,
      kind: note.target.kind,
      targetLabel: note.targetLabel,
      version: note.version,
      updatedAt: note.updatedAt,
    },
    versions: {
      items: versions.slice(0, 50),
      nextCursor:
        versions.length > 50 && last
          ? btoa(encodeURIComponent(JSON.stringify({ version: last.version })))
          : null,
    },
    selected,
    highlights,
  };
}
function targetParams(target: NoteTarget) {
  return [
    scopeOf(target) === "player" ? target.targetId : null,
    target.kind === "venue" ? target.targetId : null,
    target.kind === "session" ? target.targetId : null,
    target.kind === "summary" ? 1 : 0,
    target.encounterId ?? null,
  ];
}
function checkOwner(ownerId: string, expected: string) {
  if (ownerId !== expected) {
    conflict("This draft belongs to a different account than the one signed in");
  }
}
function rejectViolation(error: unknown): never {
  if (violationOf(error)) {
    conflict("The save target or summary conflicts with another change. Check the latest state.");
  }
  throw error;
}

function confirmedCreate(
  row: NoteRow & { deleted_at: number | null },
  input: z.infer<typeof createNoteSchema>,
): NoteSaved {
  const kind = row.player_id
    ? row.is_summary
      ? "summary"
      : "observation"
    : row.venue_id
      ? "venue"
      : "session";
  if (
    row.deleted_at === null &&
    kind === input.target.kind &&
    (row.player_id ?? row.venue_id ?? row.session_id) === input.target.targetId &&
    row.encounter_id === (input.target.encounterId ?? null) &&
    row.observed_at === input.observedAt &&
    row.markdown === input.markdown
  ) {
    return { id: row.id, version: row.version, updatedAt: row.updated_at };
  }
  return conflict("A note with the same ID is already saved with different content");
}

export async function createNote(
  ownerId: string,
  input: z.infer<typeof createNoteSchema>,
): Promise<NoteSaved> {
  checkOwner(ownerId, input.expectedUserId);
  const existing = await first<NoteRow & { deleted_at: number | null }>(
    `${noteSelect} WHERE n.owner_id=?1 AND n.id=?2`,
    ownerId,
    input.id,
  );
  if (existing) {
    return confirmedCreate(existing, input);
  }
  await getNewNoteContext(ownerId, input.target, "UTC");
  try {
    const row = await first<NoteSaved>(
      `INSERT INTO notes (owner_id,id,player_id,venue_id,session_id,is_summary,encounter_id,observed_at,markdown,edit_group,created_at,updated_at)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,CAST(unixepoch('subsec')*1000 AS INTEGER)
      WHERE ?11<=CAST(unixepoch('subsec')*1000 AS INTEGER) AND (?8 IS NULL OR ?8<=CAST(unixepoch('subsec')*1000 AS INTEGER))
      RETURNING id,version,updated_at AS updatedAt`,
      ownerId,
      input.id,
      ...targetParams(input.target),
      input.observedAt,
      input.markdown,
      input.editGroup,
      input.createdAt,
    );
    if (!row) {
      return conflict("The date and time can't be in the future");
    }
    return row;
  } catch (error) {
    if (violationOf(error) === "unique") {
      // 同時に届いた同一IDの初版も、保存済みの内容を照合して確定する。
      const current = await first<NoteRow & { deleted_at: number | null }>(
        `${noteSelect} WHERE n.owner_id=?1 AND n.id=?2`,
        ownerId,
        input.id,
      );
      if (current) {
        return confirmedCreate(current, input);
      }
    }
    return rejectViolation(error);
  }
}

export async function saveNote(
  ownerId: string,
  noteId: string,
  input: z.infer<typeof saveNoteSchema>,
): Promise<NoteSaved> {
  checkOwner(ownerId, input.expectedUserId);
  const { note } = await getNote(ownerId, noteId, "UTC");
  if (note.version !== input.expectedVersion) {
    // 応答を受け取れなかった保存の再送。サーバーの内容が原稿と同じなら確定済みとして扱う。
    if (
      note.markdown === input.markdown &&
      note.observedAt === input.observedAt &&
      note.target.kind === input.target.kind &&
      note.target.targetId === input.target.targetId &&
      (note.target.encounterId ?? null) === (input.target.encounterId ?? null)
    ) {
      return { id: note.id, version: note.version, updatedAt: note.updatedAt };
    }
    return conflict(
      "This note was updated elsewhere. Your draft is kept on this device. Check the latest version.",
    );
  }
  if (
    note.target.kind !== input.target.kind ||
    (note.target.kind !== "observation" && note.target.targetId !== input.target.targetId)
  ) {
    conflict("Only observations can change their save target");
  }
  // 削除済みの関連先でも本文は編集できる。関連を変更するときだけ有効な保存先を検証する。
  if (
    note.target.targetId !== input.target.targetId ||
    (note.target.encounterId ?? null) !== (input.target.encounterId ?? null)
  ) {
    await getNewNoteContext(ownerId, input.target, "UTC");
  }
  if (input.observedAt !== null && input.observedAt > Date.now()) {
    conflict("The observation time can't be in the future");
  }
  try {
    const results = await batch<NoteSaved>([
      stmt(
        `INSERT INTO note_history(owner_id,note_id,version,markdown,saved_at)
        SELECT owner_id,id,version,markdown,updated_at FROM notes WHERE owner_id=?1 AND id=?2 AND version=?3 AND edit_group<>?4 AND markdown<>?5 AND deleted_at IS NULL`,
        ownerId,
        noteId,
        input.expectedVersion,
        input.editGroup,
        input.markdown,
      ),
      stmt(
        `UPDATE notes SET edit_group=CASE WHEN markdown<>?5 THEN ?4 ELSE edit_group END,markdown=?5,
        updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER),player_id=?6,venue_id=?7,session_id=?8,is_summary=?9,encounter_id=?10,observed_at=?11,version=version+1
        WHERE owner_id=?1 AND id=?2 AND version=?3 AND deleted_at IS NULL RETURNING id,version,updated_at AS updatedAt`,
        ownerId,
        noteId,
        input.expectedVersion,
        input.editGroup,
        input.markdown,
        ...targetParams(input.target),
        input.observedAt,
      ),
    ]);
    const saved = results[1]?.results[0];
    if (!saved) {
      return await rejectNoChange("notes", ownerId, noteId);
    }
    return saved;
  } catch (error) {
    return rejectViolation(error);
  }
}
