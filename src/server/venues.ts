// サーバー専用。店舗（名前のみ）。
import { z } from "zod";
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
  let key: { time: number; id: string } | null = null;
  if (cursor) {
    try {
      key = z
        .object({ time: z.number(), id: z.string() })
        .parse(JSON.parse(decodeURIComponent(atob(cursor))));
    } catch {
      conflict("Invalid list cursor");
    }
  }
  const rows = await all<{
    id: string;
    version: number;
    markdown: string;
    createdAt: number;
    updatedAt: number;
  }>(
    `SELECT id,version,markdown,created_at AS createdAt,updated_at AS updatedAt FROM venue_notes
     WHERE owner_id=?1 AND venue_id=?2 AND deleted_at IS NULL
     AND (?3 IS NULL OR updated_at<?3 OR (updated_at=?3 AND id<?4))
     ORDER BY updated_at DESC,id DESC LIMIT 51`,
    ownerId,
    venueId,
    key?.time ?? null,
    key?.id ?? null,
  );
  const last = rows[49];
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
      nextCursor:
        rows.length > 50 && last
          ? btoa(encodeURIComponent(JSON.stringify({ time: last.updatedAt, id: last.id })))
          : null,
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
      conflict("A venue with the same ID already exists");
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
