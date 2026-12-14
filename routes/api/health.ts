import { defineHandler } from "void";
import { db, sql } from "void/db";

// GET /api/health — Worker と D1 の疎通確認用。
export const GET = defineHandler(async (c) => {
  try {
    await db.run(sql`select 1`);
    return { status: "ok", database: "ok" };
  } catch {
    c.status(503);
    return { status: "error", database: "unreachable" };
  }
});
