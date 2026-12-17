import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "void/client";

/**
 * パスキーと OAuth 承認に対応した認証クライアント。画面からは `void/client` の auth ではなくこちらを使う。
 * oauthProviderClient は、OAuth の承認の途中で開いたページ（署名つきクエリ）からの送信に、そのクエリを添える。
 */
export const auth = createAuthClient({ plugins: [passkeyClient(), oauthProviderClient()] });

/**
 * MCP クライアントの承認の途中でログインしているか（認可サーバーが付けた署名 `sig` がクエリにある）。
 * このときは、ログインの応答を受けた認証クライアントが承認の続きへ移るので、ホームへ移動しない。
 */
export function isOAuthContinuation(): boolean {
  return new URLSearchParams(window.location.search).has("sig");
}
