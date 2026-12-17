import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { jwt } from "better-auth/plugins";
import { describe, expect, it } from "vite-plus/test";
import { run } from "../src/server/d1";
import { handleMcpRequest, needsWriteScope } from "../src/server/mcp/server";
import { OAUTH_SCOPES } from "../src/shared/oauth";
import { useTestDb } from "./helpers/db";

const ORIGIN = "http://localhost:3000";
const RESOURCE = `${ORIGIN}/mcp`;

// 本番と同じ jwt + mcp の構成。トークンの署名鍵はメモリに置く。
const auth = betterAuth({
  baseURL: ORIGIN,
  basePath: "/api/auth",
  secret: "test-secret-test-secret-test-secret",
  database: memoryAdapter({
    jwks: [],
    verification: [],
    oauthClient: [],
    oauthResource: [],
    oauthClientResource: [],
  }),
  disabledPaths: ["/token"],
  telemetry: { enabled: false },
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: "/login",
      consentPage: "/oauth/consent",
      resource: RESOURCE,
      scopes: OAUTH_SCOPES,
    }),
  ],
});

async function token(claims: { sub: string; azp: string; aud: string; scope: string }) {
  const { token: signed } = await auth.api.signJWT({
    body: { payload: { ...claims, iss: `${ORIGIN}/api/auth` } },
  });
  return signed;
}

function post(body: unknown, bearer?: string) {
  const headers = new Headers({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  });
  if (bearer) {
    headers.set("authorization", `Bearer ${bearer}`);
  }
  return new Request(RESOURCE, { method: "POST", headers, body: JSON.stringify(body) });
}

const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
const leave = {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "leave_table", arguments: {} },
};

describe("MCP の認可", () => {
  const t = useTestDb();
  /** 承認済みの本人とクライアント。 */
  async function approved() {
    const ownerId = await t.newOwner();
    const clientId = `client-${crypto.randomUUID()}`;
    await run(
      "INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1, 'U', ?1 || '@example.com', 0, 0, 0)",
      ownerId,
    );
    await run(
      "INSERT INTO oauthClient (id, clientId, redirectUris) VALUES (?1, ?1, '[]')",
      clientId,
    );
    await run(
      "INSERT INTO oauthConsent (id, clientId, userId, scopes, createdAt, updatedAt) VALUES (?2, ?2, ?1, '[]', 0, 0)",
      ownerId,
      clientId,
    );
    return { ownerId, clientId };
  }

  it("トークンがなければ 401 で、保護されたリソースの情報の場所を知らせる", async () => {
    const response = await handleMcpRequest(auth, post(listTools));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("宛先（aud）が /mcp でないトークンは拒否する", async () => {
    const { ownerId, clientId } = await approved();
    const other = await token({
      sub: ownerId,
      azp: clientId,
      aud: `${ORIGIN}/api/auth`,
      scope: "sapphire:read sapphire:write",
    });
    expect((await handleMcpRequest(auth, post(listTools, other))).status).toBe(401);

    const valid = await token({
      sub: ownerId,
      azp: clientId,
      aud: RESOURCE,
      scope: "sapphire:read sapphire:write",
    });
    const response = await handleMcpRequest(auth, post(listTools, valid));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("get_current_table");
  });

  it("承認を取り消したクライアントのトークンは、期限内でも 401", async () => {
    const { ownerId, clientId } = await approved();
    const valid = await token({
      sub: ownerId,
      azp: clientId,
      aud: RESOURCE,
      scope: "sapphire:read",
    });
    await run("DELETE FROM oauthConsent WHERE userId = ?1 AND clientId = ?2", ownerId, clientId);
    const response = await handleMcpRequest(auth, post(listTools, valid));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("sapphire:read だけのトークンで書き込みのツールを呼ぶと 403 insufficient_scope", async () => {
    const { ownerId, clientId } = await approved();
    const readOnly = await token({
      sub: ownerId,
      azp: clientId,
      aud: RESOURCE,
      scope: "sapphire:read",
    });
    const response = await handleMcpRequest(auth, post(leave, readOnly));
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    expect(response.headers.get("www-authenticate")).toContain('scope="sapphire:write"');
    // 読み取りは呼べる
    expect((await handleMcpRequest(auth, post(listTools, readOnly))).status).toBe(200);
  });

  it("一括の呼び出しに書き込みが1つでも含まれれば sapphire:write が要る", () => {
    expect(needsWriteScope([listTools, leave], ["sapphire:read"])).toBe(true);
    expect(needsWriteScope([listTools, leave], ["sapphire:read", "sapphire:write"])).toBe(false);
    expect(
      needsWriteScope({ ...leave, params: { name: "get_current_table", arguments: {} } }, [
        "sapphire:read",
      ]),
    ).toBe(false);
  });
});
