// サーバー専用。店舗（名前のみ）。
import type { z } from "zod";
import type { createVenueSchema, renameVenueSchema } from "../shared/schemas";
import type { NoteListItem, Page, Venue } from "../shared/types";
import { all, first, run, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";

/** 名前順。削除済みは含めない。 */
export async function listVenues(ownerId: string): Promise<Array<Venue>> {
  return all<Venue>(
    "SELECT id, name, version FROM venues WHERE owner_id = ?1 AND deleted_at IS NULL ORDER BY name, id",
    ownerId,
  );
}

/** 店舗と店舗メモ（更新の新しい順）。本人のものでなければ 404。 */
export async function getVenueDetail(
  ownerId: string,
  venueId: string,
  cursor: string | null,
): Promise<{ venue: Venue; notes: Page<NoteListItem> }> {
  const venue = await first<Venue>(
    "SELECT id,name,version FROM venues WHERE owner_id=?1 AND id=?2 AND deleted_at IS NULL",
    ownerId,
    venueId,
  );
  if (!venue) {
    return notFound();
  }
  let offset = 0;
  if (cursor) {
    try {
      offset = Number(atob(cursor));
      if (!Number.isSafeInteger(offset) || offset < 0) {
        conflict("一覧の続きが不正です");
      }
    } catch {
      conflict("一覧の続きが不正です");
    }
  }
  const rows = await all<{
    id: string;
    version: number;
    markdown: string;
    createdAt: number;
    updatedAt: number;
  }>(
    `SELECT id,version,markdown,created_at AS createdAt,updated_at AS updatedAt FROM notes
     WHERE owner_id=?1 AND venue_id=?2 AND deleted_at IS NULL
     ORDER BY updated_at DESC,id DESC LIMIT 51 OFFSET ?3`,
    ownerId,
    venueId,
    offset,
  );
  return {
    venue,
    notes: {
      items: rows.slice(0, 50).map((row) => ({
        id: row.id,
        version: row.version,
        target: { kind: "venue", targetId: venueId },
        targetLabel: venue.name,
        excerpt: row.markdown.slice(0, 80),
        observedAt: null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      nextCursor: rows.length > 50 ? btoa(String(offset + 50)) : null,
    },
  };
}

/** 店舗を登録する。自動ではセッションを開始しない。 */
export async function createVenue(
  ownerId: string,
  input: z.infer<typeof createVenueSchema>,
): Promise<void> {
  try {
    await run(
      "INSERT INTO venues (owner_id, id, name) VALUES (?1, ?2, ?3)",
      ownerId,
      input.id,
      input.name,
    );
  } catch (error) {
    if (violationOf(error) === "unique") {
      conflict("同じIDの店舗が既に登録されています");
    }
    throw error;
  }
}

export async function renameVenue(
  ownerId: string,
  venueId: string,
  input: z.infer<typeof renameVenueSchema>,
): Promise<void> {
  const changes = await run(
    `UPDATE venues SET name = ?4, version = version + 1
     WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL`,
    ownerId,
    venueId,
    input.expectedVersion,
    input.name,
  );
  if (changes === 0) {
    await rejectNoChange("venues", ownerId, venueId);
  }
}
