// サーバー専用。本人は認証結果で決める（入力値からは決めない）。
import type { CloudContext } from "void";
import { requireAuth } from "void/auth";

/** Loader 用。未認証なら /login へ移動させる。 */
export function ownerForLoader(c: CloudContext): string {
  return requireAuth(c, { throwRedirect: "/login" }).id;
}

/** Action 用。未認証なら 401。 */
export function ownerForAction(c: CloudContext): string {
  return requireAuth(c).id;
}

/** 表示用のタイムゾーン（middleware/02.auth.ts が設定する）。 */
export function timezoneOf(c: CloudContext): string {
  return c.get("shared").timezone;
}
