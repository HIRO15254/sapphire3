import { defineHandler } from "void";
import { getAuth } from "void/auth";

// OAuth の発見用の文書をサイト直下で返す（Better Auth の基準パスは /api/auth なので、ここから渡す）。
// /.well-known/oauth-protected-resource（/mcp 付きの別名も）と /.well-known/oauth-authorization-server/api/auth。
// それ以外は Better Auth が 404 を返す。
export const GET = defineHandler((c) => getAuth(c).handler(c.req.raw));
