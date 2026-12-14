// サーバー専用。論理削除と取り消し（docs/specs/sessions.md「削除と復元」、docs/database.md）。
import type { z } from "zod";
import type { deleteSchema, restoreSchema } from "../shared/schemas";
import type { Page, TrashItem } from "../shared/types";

/** 削除の新しい順。timezone は識別用の表示に使う。 */
export async function listTrash(
  ownerId: string,
  cursor: string | null,
  timezone: string,
): Promise<Page<TrashItem>> {
  throw new Error("未実装");
}

/** 進行中でも削除できる。未終了の対象は削除時刻で計時を止める。 */
export async function deleteRecord(
  ownerId: string,
  input: z.infer<typeof deleteSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 削除を取り消す。復元しただけでは計時を再開しない。重複や版の競合なら削除状態を維持する。 */
export async function restoreRecord(
  ownerId: string,
  input: z.infer<typeof restoreSchema>,
): Promise<void> {
  throw new Error("未実装");
}
