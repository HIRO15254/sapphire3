import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { jwt } from "better-auth/plugins";
import { defineAuth } from "void/auth";
import { MCP_PATH, OAUTH_SCOPES } from "./src/shared/oauth";

// メール + パスワードに加えてパスキーを使う。
// rpID と origin はリクエストのオリジン（Void が設定する baseURL）から決まる。
// 外部の Claude 向けに、MCP の OAuth 認可サーバーを兼ねる（docs/specs/mcp.md）。
export default defineAuth(({ defaults, request }) => ({
  ...defaults,
  // セッションのJWTを発行する /token はアクセストークンと同じ鍵で署名するので無効にする。
  disabledPaths: ["/token"],
  plugins: [
    ...(defaults.plugins ?? []),
    passkey({ rpName: "sapphire3" }),
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/login",
      consentPage: "/oauth/consent",
      // トークンの宛先（aud）。リクエストのオリジンの /mcp（本番は https://sapphire3.hiro15254.com/mcp）。
      resource: `${new URL(request.url).origin}${MCP_PATH}`,
      scopes: OAUTH_SCOPES,
      // claude.ai と Claude Code は動的登録（DCR）で自分を登録する。つなぐには本人のログインと承認が要る。
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Claude Code の戻り先は http://localhost:<任意のポート>。native として登録する。
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultScopes: OAUTH_SCOPES,
      // 使用済みのリフレッシュトークンは猶予なしで拒否する。
      refreshTokenReuseInterval: 0,
    }),
  ],
}));
