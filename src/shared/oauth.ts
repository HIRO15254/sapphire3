// MCP の OAuth で使う権限（docs/specs/mcp.md「権限」）。画面とサーバーの両方から読む。

/** MCP のエンドポイントのパス。protected resource の `resource` はこのパスの完全なURL。 */
export const MCP_PATH = "/mcp";

export const READ_SCOPE = "sapphire:read";
export const WRITE_SCOPE = "sapphire:write";

/** 認可サーバーが扱う権限。openid と offline_access（リフレッシュトークン）は OAuth の標準の権限。 */
export const OAUTH_SCOPES = ["openid", "offline_access", READ_SCOPE, WRITE_SCOPE];

/** 承認画面と連携アプリの一覧で、権限を本人に説明する文言。 */
export const SCOPE_LABELS: ReadonlyMap<string, string> = new Map([
  ["openid", "Know who you are"],
  ["offline_access", "Stay connected without asking again"],
  [READ_SCOPE, "Read your sessions, players, venues, tags, and notes"],
  [WRITE_SCOPE, "Write notes, players, and tags, and start, join, leave, and finish sessions"],
]);
