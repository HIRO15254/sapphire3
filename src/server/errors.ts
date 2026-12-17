// サーバー専用。状態に応じた HTTP エラー（docs/api.md「認証・エラー」）。
import { HTTPException } from "hono/http-exception";
import { first } from "./d1";

/** 本人の対象がない。本人以外のIDも存在しない場合と同じ扱いにする。 */
export function notFound(message = "Not found"): never {
  throw new HTTPException(404, { message });
}

/** 版や状態の競合。画面は入力を残したまま message を表示する。 */
export function conflict(message: string): never {
  throw new HTTPException(409, { message });
}

export const STALE_MESSAGE = "This was updated elsewhere. Check the latest state and try again.";

/**
 * 更新が0件だったときに呼ぶ。本人の対象がなければ 404、あれば版や状態の競合として 409。
 * （D1 の 0件更新はエラーにならないので、呼び出し側で必ず件数を確認する）
 */
export async function rejectNoChange(
  table:
    | "venues"
    | "play_sessions"
    | "players"
    | "encounters"
    | "player_notes"
    | "venue_notes"
    | "session_notes"
    | "tags",
  ownerId: string,
  id: string,
  message = STALE_MESSAGE,
): Promise<never> {
  const row = await first(`SELECT 1 FROM ${table} WHERE owner_id = ?1 AND id = ?2`, ownerId, id);
  if (!row) {
    notFound();
  }
  conflict(message);
}
