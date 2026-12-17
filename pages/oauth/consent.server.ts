import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { getAuth } from "void/auth";
import { notFound } from "../../src/server/errors";
import { ownerForLoader } from "../../src/server/owner";

export type Props = InferProps<typeof loader>;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * 承認画面。認可サーバーが署名したクエリ（client_id・redirect_uri・scope など）で開く。
 * 署名が合わない・期限切れのクエリは、表示内容を信用できないので 404。
 */
export const loader = defineHandler(async (c) => {
  ownerForLoader(c);
  const query = new URL(c.req.url).search.slice(1);
  const params = new URLSearchParams(query);
  const clientId = params.get("client_id");
  const redirectUri = URL.parse(params.get("redirect_uri") ?? "");
  const auth = getAuth(c);
  if (
    !clientId ||
    !redirectUri ||
    !(await verifyOAuthQueryParams(query, (await auth.$context).secret))
  ) {
    return notFound("This approval link is invalid or has expired. Connect again from the app.");
  }
  const client = await auth.api.getOAuthClientPublic({
    query: { client_id: clientId },
    headers: c.req.raw.headers,
  });
  return {
    clientName: client.client_name ?? null,
    clientUri: client.client_uri ?? null,
    redirectHost: redirectUri.host,
    /** 戻り先がこの端末の中だけ（Claude Code などのローカルのアプリ） */
    loopback: LOOPBACK_HOSTS.has(redirectUri.hostname),
    scopes: (params.get("scope") ?? "").split(" ").filter(Boolean),
  };
});

export const head = defineHead(() => ({ title: "Connect an app" }));
