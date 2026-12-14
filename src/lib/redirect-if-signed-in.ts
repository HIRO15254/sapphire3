import { HTTPException } from "hono/http-exception";
import type { CloudContext } from "void";
import { getUser } from "void/auth";

/** ログイン済みならホームへ移動させる（ログイン・新規登録ページ用）。 */
export function redirectIfSignedIn(c: CloudContext) {
  if (getUser()) {
    throw new HTTPException(302, { res: c.redirect("/") });
  }
}
