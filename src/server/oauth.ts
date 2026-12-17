// サーバー専用。MCP の承認（Better Auth の OAuth のテーブル）を本人の単位で読む・消す（docs/database.md「Better Auth が管理するテーブル」）。
import { z } from "zod";
import { all, batch, first, stmt } from "./d1";
import { notFound } from "./errors";

export type ConnectedApp = {
  clientId: string;
  name: string | null;
  scopes: Array<string>;
  /** 最初に承認した日時（UTCミリ秒） */
  approvedAt: number;
};

const scopeList = z.array(z.string());

/** Better Auth は権限の配列を JSON の文字列として、さらに JSON の文字列にして保存している。 */
function parseScopes(text: string): Array<string> {
  let value: unknown = text;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    value = JSON.parse(value);
  }
  return scopeList.parse(value);
}

/** 承認済みのアプリ。新しい承認から順に。 */
export async function listConnectedApps(ownerId: string): Promise<Array<ConnectedApp>> {
  const rows = await all<{
    clientId: string;
    name: string | null;
    scopes: string;
    approvedAt: number;
  }>(
    `SELECT c.clientId AS clientId, k.name AS name, c.scopes AS scopes, c.createdAt AS approvedAt
    FROM oauthConsent c JOIN oauthClient k ON k.clientId = c.clientId
    WHERE c.userId = ?1 ORDER BY c.createdAt DESC, c.clientId`,
    ownerId,
  );
  return rows.map((row) => ({ ...row, scopes: parseScopes(row.scopes) }));
}

/** 承認が残っているか。アクセストークンはJWTなので、取り消しは毎回これで反映する。 */
export async function hasConsent(ownerId: string, clientId: string): Promise<boolean> {
  return (
    (await first(
      "SELECT 1 FROM oauthConsent WHERE userId = ?1 AND clientId = ?2",
      ownerId,
      clientId,
    )) !== null
  );
}

/** 承認と、そのアプリのトークンを消す。承認がなければ 404。 */
export async function revokeApp(ownerId: string, clientId: string): Promise<void> {
  const results = await batch([
    stmt("DELETE FROM oauthAccessToken WHERE userId = ?1 AND clientId = ?2", ownerId, clientId),
    stmt("DELETE FROM oauthRefreshToken WHERE userId = ?1 AND clientId = ?2", ownerId, clientId),
    stmt("DELETE FROM oauthConsent WHERE userId = ?1 AND clientId = ?2", ownerId, clientId),
  ]);
  if (!results.at(-1)?.meta.changes) {
    notFound();
  }
}
