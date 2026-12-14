// サーバー専用。人物と人物タグの付与（docs/specs/notes.md「人物とタグ」）。
import type { z } from "zod";
import type { createPlayerSchema, renamePlayerSchema, setTagSchema } from "../shared/schemas";
import type { Page, PlayerDetail, PlayerListItem } from "../shared/types";

/**
 * 直近に同卓した順（同卓歴のない人物は後ろ）。削除済みは含めない。
 * limit の既定は50。ホームとセッション詳細の入卓候補は limit 200・cursor なしで呼ぶ。
 */
export async function listPlayers(
  ownerId: string,
  options: { cursor?: string | null; limit?: number },
): Promise<Page<PlayerListItem>> {
  throw new Error("未実装");
}

/** 人物の詳細。本人のものでなければ 404。timezone はメモと同卓の表示用。 */
export async function getPlayerDetail(
  ownerId: string,
  playerId: string,
  options: { tab: "observations" | "encounters"; cursor: string | null; timezone: string },
): Promise<PlayerDetail> {
  throw new Error("未実装");
}

/** セッションなしでも登録できる。name: null は仮登録。 */
export async function createPlayer(
  ownerId: string,
  input: z.infer<typeof createPlayerSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 名前を変更する。同名の別人とは統合しない。 */
export async function renamePlayer(
  ownerId: string,
  playerId: string,
  input: z.infer<typeof renamePlayerSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 反転ではなく、付与済みかどうかを指定した値にする（同じ指定の繰り返しは成功）。 */
export async function setTag(
  ownerId: string,
  playerId: string,
  input: z.infer<typeof setTagSchema>,
): Promise<void> {
  throw new Error("未実装");
}
