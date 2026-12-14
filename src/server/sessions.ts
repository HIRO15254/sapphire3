// サーバー専用。セッションと同卓履歴（docs/specs/sessions.md、docs/database.md）。
// 0件更新は成功ではない。本人の対象がなければ notFound()、版や状態の不一致は conflict()。
import type { z } from "zod";
import type {
  addEncounterSchema,
  correctEncounterSchema,
  correctSessionSchema,
  finishSchema,
  joinSchema,
  leaveSchema,
  startSchema,
} from "../shared/schemas";
import type { HomeData, Page, SessionDetail, SessionSummary } from "../shared/types";

/** `/` の Loader。起動時に必要なものを1回の batch で読む。 */
export async function getHome(ownerId: string): Promise<HomeData> {
  throw new Error("未実装");
}

/** サーバー時刻で開始する。進行中の別セッションがあれば 409（自動で終了しない）。 */
export async function startSession(
  ownerId: string,
  input: z.infer<typeof startSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 指定した未終了セッションに現在時刻で入卓する。新規人物と入卓は一括で確定する。 */
export async function joinTable(ownerId: string, input: z.infer<typeof joinSchema>): Promise<void> {
  throw new Error("未実装");
}

/** 指定した進行中の区間だけを現在時刻で退卓にする。 */
export async function leaveTable(
  ownerId: string,
  input: z.infer<typeof leaveSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 通常は現在時刻、終了忘れなら確認した時刻で終了する。 */
export async function finishSession(
  ownerId: string,
  input: z.infer<typeof finishSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 開始済み・終了済みを問わず、指定したセッションに1区間を追加する。 */
export async function addEncounter(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof addEncounterSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 店舗と期間を訂正する。endedAt: null で終了の取り消し。 */
export async function correctSession(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof correctSessionSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 区間の人物・時刻・手掛かり・所属セッションを訂正する。sessionId は訂正前の所属。 */
export async function correctEncounter(
  ownerId: string,
  sessionId: string,
  input: z.infer<typeof correctEncounterSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 開始の新しい順。 */
export async function listSessions(
  ownerId: string,
  cursor: string | null,
): Promise<Page<SessionSummary>> {
  throw new Error("未実装");
}

/** セッション詳細。本人のものでなければ 404。timezone はメモの targetLabel 用。 */
export async function getSessionDetail(
  ownerId: string,
  sessionId: string,
  timezone: string,
): Promise<SessionDetail> {
  throw new Error("未実装");
}
