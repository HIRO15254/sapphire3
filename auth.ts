import { passkey } from "@better-auth/passkey";
import { defineAuth } from "void/auth";

// メール + パスワードに加えてパスキーを使う。
// rpID と origin はリクエストのオリジン（Void が設定する baseURL）から決まる。
export default defineAuth(({ defaults }) => ({
  ...defaults,
  plugins: [...(defaults.plugins ?? []), passkey({ rpName: "sapphire3" })],
}));
