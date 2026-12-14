import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "void/client";

/** パスキー対応の認証クライアント。画面からは `void/client` の auth ではなくこちらを使う。 */
export const auth = createAuthClient({ plugins: [passkeyClient()] });
