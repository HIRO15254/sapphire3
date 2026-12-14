// サーバー専用。本人は認証結果で決める（入力値からは決めない）。
import type { CloudContext } from "void";
import { requireAuth } from "void/auth";
import { notFound } from "./errors";

/** Loader 用。未認証なら /login へ移動させる。 */
export function ownerForLoader(c: CloudContext): string {
  return requireAuth(c, { throwRedirect: "/login" }).id;
}

/** Action 用。未認証なら 401。 */
export function ownerForAction(c: CloudContext): string {
  return requireAuth(c).id;
}

/** パス変数（`[playerId]` など）。なければ 404。 */
export function paramOf(c: CloudContext, name: string): string {
  return c.req.param(name) ?? notFound();
}

/** 表示用のタイムゾーン（middleware/02.auth.ts が設定する）。 */
export function timezoneOf(c: CloudContext): string {
  return c.get("shared").timezone;
}
