// サーバー専用。メモ。持ち主の種類（人物・店舗・セッション）ごとにテーブルが分かれる。
import type { z } from "zod";
import type { createNoteSchema, NoteSaved, saveNoteSchema } from "../shared/schemas";
import { noteScopeOf } from "../shared/note-scope";
import { playerLabel } from "../shared/player-label";
import { formatDateTime } from "../shared/time";
import type { HighlightSettings, NoteDetail, NoteScope, NoteTarget } from "../shared/types";
import { first, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";
import { getHighlights } from "./settings";

export type NoteEditorContext = { targetLabel: string; highlights: HighlightSettings };

/** メモの画面・Action のパスが指す持ち主（`/players/[playerId]/notes/…` など）。 */
export type NoteRoute = { scope: NoteScope; targetId: string };

const tables = {
  player: { table: "player_notes", column: "player_id" },
  venue: { table: "venue_notes", column: "venue_id" },
  session: { table: "session_notes", column: "session_id" },
} as const;

type NoteRow = {
  id: string;
  version: number;
  targetId: string;
  isSummary: number;
  observedAt: number | null;
  markdown: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

const now = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";

/** 削除中も含めて1件読む。人物のメモだけが まとめ・観測日時 を持つ。 */
function readNote(ownerId: string, scope: NoteScope, noteId: string) {
  const { table, column } = tables[scope];
  const player = scope === "player";
  return first<NoteRow>(
    `SELECT id, version, ${column} AS targetId,
    ${player ? "is_summary" : "0"} AS isSummary, ${player ? "observed_at" : "NULL"} AS observedAt,
    markdown, created_at AS createdAt, updated_at AS updatedAt, deleted_at AS deletedAt
    FROM ${table} WHERE owner_id = ?1 AND id = ?2`,
    ownerId,
    noteId,
  );
}

function targetOf(scope: NoteScope, row: NoteRow): NoteTarget {
  if (scope === "player") {
    return { kind: row.isSummary ? "summary" : "observation", targetId: row.targetId };
  }
  return { kind: scope, targetId: row.targetId };
}

/** 持ち主の表示名。`includeDeleted` なら削除中の持ち主の名前も返す（既存のメモは関連先が削除されても開ける）。 */
async function labelOf(
  ownerId: string,
  scope: NoteScope,
  targetId: string,
  timezone: string,
  includeDeleted: boolean,
): Promise<string | null> {
  const alive = includeDeleted ? "" : "AND deleted_at IS NULL";
  if (scope === "player") {
    const player = await first<{ name: string | null }>(
      `SELECT name FROM players WHERE owner_id = ?1 AND id = ?2 ${alive}`,
      ownerId,
      targetId,
    );
    return player ? playerLabel(player.name, targetId) : null;
  }
  if (scope === "venue") {
    const venue = await first<{ name: string }>(
      `SELECT name FROM venues WHERE owner_id = ?1 AND id = ?2 ${alive}`,
      ownerId,
      targetId,
    );
    return venue?.name ?? null;
  }
  const session = await first<{ name: string; startedAt: number }>(
    `SELECT v.name, s.started_at AS startedAt FROM play_sessions s
    JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id
    WHERE s.owner_id = ?1 AND s.id = ?2 ${includeDeleted ? "" : "AND s.deleted_at IS NULL"}`,
    ownerId,
    targetId,
  );
  return session ? `${session.name} ${formatDateTime(session.startedAt, timezone)}` : null;
}

/** 新規メモの画面。保存先が削除中・他人のものなら 404。 */
export async function getNewNoteContext(
  ownerId: string,
  target: NoteTarget,
  timezone: string,
): Promise<NoteEditorContext> {
  const scope = noteScopeOf(target.kind);
  const label = await labelOf(ownerId, scope, target.targetId, timezone, false);
  if (label === null) {
    return notFound("The place to save the note was not found");
  }
  return { targetLabel: label, highlights: await getHighlights(ownerId, scope) };
}

/** メモの画面。パスの持ち主のメモでなければ 404。持ち主が削除中でも本文は開ける。 */
export async function getNote(
  ownerId: string,
  route: NoteRoute,
  noteId: string,
  timezone: string,
): Promise<{ note: NoteDetail } & NoteEditorContext> {
  const row = await readNote(ownerId, route.scope, noteId);
  if (!row || row.deletedAt !== null || row.targetId !== route.targetId) {
    return notFound();
  }
  const targetLabel =
    (await labelOf(ownerId, route.scope, row.targetId, timezone, true)) ?? "Deleted";
  return {
    note: {
      id: row.id,
      version: row.version,
      target: targetOf(route.scope, row),
      targetLabel,
      excerpt: row.markdown.slice(0, 80),
      markdown: row.markdown,
      observedAt: row.observedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
    targetLabel,
    highlights: await getHighlights(ownerId, route.scope),
  };
}

/** 送り先のパスと、原稿の保存先が同じ持ち主を指していること。 */
function checkRoute(route: NoteRoute, target: NoteTarget) {
  if (noteScopeOf(target.kind) !== route.scope || target.targetId !== route.targetId) {
    conflict("The save target doesn't match where this note was sent");
  }
}
function checkOwner(ownerId: string, expected: string) {
  if (ownerId !== expected) {
    conflict("This draft belongs to a different account than the one signed in");
  }
}
function rejectViolation(error: unknown): never {
  if (violationOf(error)) {
    conflict("This player already has a summary. Check the latest state.");
  }
  throw error;
}

/** 保存済みの内容が原稿と同じか（応答を受け取れなかった送信の再送を、確定済みとして扱う）。 */
function sameContent(
  scope: NoteScope,
  row: NoteRow,
  input: { target: NoteTarget; observedAt: number | null; markdown: string },
) {
  const target = targetOf(scope, row);
  return (
    row.deletedAt === null &&
    target.kind === input.target.kind &&
    target.targetId === input.target.targetId &&
    row.observedAt === input.observedAt &&
    row.markdown === input.markdown
  );
}

export async function createNote(
  ownerId: string,
  route: NoteRoute,
  input: z.infer<typeof createNoteSchema>,
): Promise<NoteSaved> {
  checkOwner(ownerId, input.expectedUserId);
  checkRoute(route, input.target);
  const confirm = (row: NoteRow): NoteSaved =>
    sameContent(route.scope, row, input)
      ? { id: row.id, version: row.version, updatedAt: row.updatedAt }
      : conflict("A note with the same ID is already saved with different content");
  const existing = await readNote(ownerId, route.scope, input.id);
  if (existing) {
    return confirm(existing);
  }
  await getNewNoteContext(ownerId, input.target, "UTC");
  const { table, column } = tables[route.scope];
  const player = route.scope === "player";
  try {
    // 執筆日時・観測日時がサーバー時刻より先なら作らない。
    const row = await first<NoteSaved>(
      `INSERT INTO ${table} (owner_id, id, ${column}, ${player ? "is_summary, observed_at, " : ""}markdown, created_at, updated_at)
      SELECT ?1, ?2, ?3, ${player ? "?6, ?7, " : ""}?4, ?5, ${now}
      WHERE ?5 <= ${now} AND (?7 IS NULL OR ?7 <= ${now})
      RETURNING id, version, updated_at AS updatedAt`,
      ownerId,
      input.id,
      input.target.targetId,
      input.markdown,
      input.createdAt,
      input.target.kind === "summary" ? 1 : 0,
      input.observedAt,
    );
    if (!row) {
      return conflict("The date and time can't be in the future");
    }
    return row;
  } catch (error) {
    if (violationOf(error) === "unique") {
      // 同時に届いた同一IDの初版も、保存済みの内容を照合して確定する。
      const current = await readNote(ownerId, route.scope, input.id);
      if (current) {
        return confirm(current);
      }
    }
    return rejectViolation(error);
  }
}

export async function saveNote(
  ownerId: string,
  route: NoteRoute,
  noteId: string,
  input: z.infer<typeof saveNoteSchema>,
): Promise<NoteSaved> {
  checkOwner(ownerId, input.expectedUserId);
  checkRoute(route, input.target);
  const row = await readNote(ownerId, route.scope, noteId);
  if (!row || row.deletedAt !== null) {
    return rejectNoChange(tables[route.scope].table, ownerId, noteId);
  }
  if (row.version !== input.expectedVersion) {
    if (sameContent(route.scope, row, input)) {
      return { id: row.id, version: row.version, updatedAt: row.updatedAt };
    }
    return conflict(
      "This note was updated elsewhere. Your draft is kept on this device. Check the latest version.",
    );
  }
  const current = targetOf(route.scope, row);
  if (
    current.kind !== input.target.kind ||
    (current.kind !== "observation" && current.targetId !== input.target.targetId)
  ) {
    conflict("Only observations can move to another player");
  }
  // 削除中の持ち主でも本文は編集できる。観測を別の人物へ移すときだけ、移り先を検証する。
  if (current.targetId !== input.target.targetId) {
    await getNewNoteContext(ownerId, input.target, "UTC");
  }
  const { table, column } = tables[route.scope];
  const player = route.scope === "player";
  // 持ち主を変えられるのは観測だけ。移り先の人物は書き込み時にも確認する。
  const moved = player
    ? "OR (is_summary = 0 AND EXISTS (SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?5 AND deleted_at IS NULL))"
    : "";
  try {
    const saved = await first<NoteSaved>(
      `UPDATE ${table} SET markdown = ?4, ${column} = ?5, ${player ? "observed_at = ?6, " : ""}
      updated_at = ${now}, version = version + 1
      WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL
      AND (${column} = ?5 ${moved}) AND (?6 IS NULL OR ?6 <= ${now})
      RETURNING id, version, updated_at AS updatedAt`,
      ownerId,
      noteId,
      input.expectedVersion,
      input.markdown,
      input.target.targetId,
      input.observedAt,
    );
    if (!saved) {
      if (input.observedAt !== null && input.observedAt > Date.now()) {
        return conflict("The observation time can't be in the future");
      }
      return await rejectNoChange(table, ownerId, noteId);
    }
    return saved;
  } catch (error) {
    return rejectViolation(error);
  }
}
