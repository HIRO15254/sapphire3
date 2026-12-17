// サーバー専用。MCP のサーバー定義と、トークンの検証後に行う本人・権限の確認（docs/specs/mcp.md）。
import { requireMcpAuth } from "@better-auth/mcp";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createInsufficientScopeError } from "better-auth/oauth2";
import { z } from "zod";
import { MCP_PATH, READ_SCOPE, WRITE_SCOPE } from "../../shared/oauth";
import { DEFAULT_TIMEZONE } from "../../shared/time";
import { first, run } from "../d1";
import { hasConsent } from "../oauth";
import { TOOLS, WRITE_TOOLS } from "./tools";
import type { ToolContext } from "./tools";

function contextOf(authInfo: AuthInfo | undefined): ToolContext {
  const ownerId = authInfo?.extra?.ownerId;
  const timezone = authInfo?.extra?.timezone;
  if (typeof ownerId !== "string" || typeof timezone !== "string") {
    throw new Error("MCP request without a verified owner");
  }
  return { ownerId, timezone };
}

/**
 * リクエストごとにサーバーを作り、本人のツールを登録する。
 * 2026-07-28 版（Claude Code）に加え、2025 年の版のクライアントにも状態を持たずに答える。
 */
export const mcpHandler = createMcpHandler(({ authInfo }) => {
  const server = new McpServer({ name: "sapphire3", version: "1.0.0" });
  const context = contextOf(authInfo);
  for (const tool of TOOLS) {
    tool.register(server, context);
  }
  return server;
});

/** 本人の表示用タイムゾーン。Web で一度もログインしていなければ本人の行を作る（middleware/02.auth.ts と同じ）。 */
export async function ownerTimezone(ownerId: string): Promise<string> {
  const profile = await first<{ timezone: string }>(
    "SELECT timezone FROM profiles WHERE owner_id = ?1",
    ownerId,
  );
  if (profile) {
    return profile.timezone;
  }
  await run("INSERT INTO profiles (owner_id) VALUES (?1) ON CONFLICT DO NOTHING", ownerId);
  return DEFAULT_TIMEZONE;
}

const message = z.object({
  method: z.string(),
  params: z.object({ name: z.string() }).partial().nullish(),
});
const messages = z.union([message.transform((item) => [item]), z.array(message)]);

/**
 * 書き込みのツールを呼ぶのに `sapphire:write` が足りないか。JSON-RPC の本文（一括も含む）を見る。
 * 読めない本文は MCP のハンドラーに任せる（形式の誤りとして答える）。
 */
export function needsWriteScope(body: unknown, scopes: ReadonlyArray<string>): boolean {
  if (scopes.includes(WRITE_SCOPE)) {
    return false;
  }
  const parsed = messages.safeParse(body);
  return (
    parsed.success &&
    parsed.data.some(
      (item) => item.method === "tools/call" && WRITE_TOOLS.has(item.params?.name ?? ""),
    )
  );
}

/** 承認が取り消されたトークン。クライアントが承認を取り直せるよう、未認証と同じ形の 401 にする。 */
function revoked(origin: string): Response {
  const description = "The approval for this app was revoked";
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32_000, message: description }, id: null },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer error="invalid_token", error_description="${description}", resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"`,
        "Access-Control-Expose-Headers": "WWW-Authenticate",
      },
    },
  );
}

/**
 * `POST /mcp`。トークンの署名・発行者・宛先（/mcp）・期限・`sapphire:read` を確かめ、
 * 本人（sub）とクライアント（azp）の承認が残っていれば、本人のツールとして答える。
 */
export function handleMcpRequest(
  auth: Parameters<typeof requireMcpAuth>[0],
  request: Request,
): Promise<Response> {
  const origin = new URL(request.url).origin;
  const resource = `${origin}${MCP_PATH}`;
  return requireMcpAuth(
    auth,
    async (verified, claims) => {
      const ownerId = claims.sub;
      const clientId = claims.azp;
      if (
        typeof ownerId !== "string" ||
        typeof clientId !== "string" ||
        !(await hasConsent(ownerId, clientId))
      ) {
        return revoked(origin);
      }
      const scopes = typeof claims.scope === "string" ? claims.scope.split(" ") : [];
      const body: unknown = await verified
        .clone()
        .json()
        .catch(() => undefined);
      if (needsWriteScope(body, scopes)) {
        throw createInsufficientScopeError([WRITE_SCOPE]);
      }
      return mcpHandler.fetch(verified, {
        authInfo: {
          token: verified.headers.get("authorization")?.replace(/^\S+\s+/, "") ?? "",
          clientId,
          scopes,
          resource: new URL(resource),
          extra: { ownerId, timezone: await ownerTimezone(ownerId) },
        },
      });
    },
    { resource, requiredScopes: [READ_SCOPE] },
  )(request);
}
