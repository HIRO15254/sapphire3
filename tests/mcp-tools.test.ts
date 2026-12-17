import type { CallToolResult } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { run } from "../src/server/d1";
import { callTool } from "../src/server/mcp/tools";
import type { ToolContext } from "../src/server/mcp/tools";
import { useTestDb } from "./helpers/db";

type Result = CallToolResult;

/** 結果の本文（JSON の文字列）。 */
function text(result: Result): string {
  const [first] = result.content;
  return first?.type === "text" ? first.text : "";
}

async function ok<T>(schema: z.ZodType<T>, call: Promise<Result>): Promise<T> {
  const result = await call;
  expect(result.isError ?? false, text(result)).toBe(false);
  return schema.parse(JSON.parse(text(result)));
}

const failure = z.object({ status: z.number(), error: z.string(), latest: z.unknown().optional() });

async function failed(call: Promise<Result>) {
  const result = await call;
  expect(result.isError).toBe(true);
  return failure.parse(JSON.parse(text(result)));
}

const saved = z.object({ id: z.string(), version: z.number() });

describe("MCP のツール", () => {
  const t = useTestDb();
  async function owner(): Promise<ToolContext> {
    const ownerId = await t.newOwner();
    await run("INSERT INTO venues (owner_id, id, name) VALUES (?1, 'v', 'Venue')", ownerId);
    return { ownerId, timezone: "Asia/Tokyo" };
  }

  it("他人の人物は存在しない場合と同じ 404 になり、書き込めない", async () => {
    const me = await owner();
    const other = await owner();
    const { playerId } = await ok(
      z.object({ playerId: z.string() }),
      callTool("create_player", me, { name: "Alice" }),
    );

    expect(await failed(callTool("get_player", other, { playerId }))).toMatchObject({
      status: 404,
    });
    expect(
      await failed(callTool("rename_player", other, { playerId, expectedVersion: 1, name: "Bob" })),
    ).toMatchObject({ status: 404 });
    expect(
      await failed(
        callTool("create_note", other, {
          target: { kind: "summary", targetId: playerId },
          markdown: "x",
        }),
      ),
    ).toMatchObject({ status: 404 });
    const mine = await ok(
      z.object({ player: z.object({ name: z.string() }) }),
      callTool("get_player", me, { playerId }),
    );
    expect(mine.player.name).toBe("Alice");
  });

  it("読んだ版が古い update_note は 409 で本文を変えず、最新の版と本文を返す", async () => {
    const me = await owner();
    const { playerId } = await ok(
      z.object({ playerId: z.string() }),
      callTool("create_player", me, { name: null }),
    );
    const target = { kind: "summary", targetId: playerId };
    const created = await ok(saved, callTool("create_note", me, { target, markdown: "first" }));
    const updated = await ok(
      saved,
      callTool("update_note", me, {
        noteId: created.id,
        expectedVersion: created.version,
        target,
        markdown: "from the app",
      }),
    );
    expect(updated.version).toBe(created.version + 1);

    const conflict = await failed(
      callTool("update_note", me, {
        noteId: created.id,
        expectedVersion: created.version,
        target,
        markdown: "stale overwrite",
      }),
    );
    expect(conflict).toMatchObject({
      status: 409,
      latest: { version: updated.version, markdown: "from the app" },
    });
    const note = await ok(
      z.object({ markdown: z.string(), version: z.number() }),
      callTool("get_note", me, { scope: "player", targetId: playerId, noteId: created.id }),
    );
    expect(note).toEqual({ markdown: "from the app", version: updated.version });
  });

  it("観測を観測日時つきで作ると、人物の観測一覧に本人のタイムゾーンの日時で出る", async () => {
    const me = await owner();
    const { playerId } = await ok(
      z.object({ playerId: z.string() }),
      callTool("create_player", me, { name: "Carol" }),
    );
    const created = await ok(
      saved,
      callTool("create_note", me, {
        target: { kind: "observation", targetId: playerId },
        observedAt: "2025-01-01T01:00:00Z",
        markdown: "3bet light from BTN",
      }),
    );
    const detail = await ok(
      z.object({
        observations: z.array(z.object({ id: z.string(), observedAt: z.string().nullable() })),
      }),
      callTool("get_player", me, { playerId }),
    );
    expect(detail.observations).toEqual([
      expect.objectContaining({ id: created.id, observedAt: "2025-01-01T10:00:00+09:00" }),
    ]);
    // 観測日時を持てるのは観測だけ
    expect(
      await failed(
        callTool("create_note", me, {
          target: { kind: "summary", targetId: playerId },
          observedAt: "2025-01-01T01:00:00Z",
          markdown: "x",
        }),
      ),
    ).toMatchObject({ status: 400 });
  });

  it("開始→新しい人物の入卓→退卓→終了で1区間が残り、進行中の二重開始は 409", async () => {
    const me = await owner();
    const { sessionId } = await ok(
      z.object({ sessionId: z.string() }),
      callTool("start_session", me, { venueId: "v" }),
    );
    expect(await failed(callTool("start_session", me, { venueId: "v" }))).toMatchObject({
      status: 409,
    });

    const table = z.object({
      session: z.object({ id: z.string(), version: z.number() }).nullable(),
      players: z.array(
        z.object({
          playerId: z.string(),
          name: z.string().nullable(),
          encounterVersion: z.number(),
        }),
      ),
    });
    const before = await ok(table, callTool("get_current_table", me, {}));
    expect(before.session?.id).toBe(sessionId);
    const joined = await ok(
      z.object({ encounterId: z.string(), playerId: z.string() }),
      callTool("join_table", me, {
        sessionId,
        sessionVersion: before.session?.version,
        player: { kind: "new", name: "Dave" },
        seat: 3,
      }),
    );
    const seated = await ok(table, callTool("get_current_table", me, {}));
    expect(seated.players).toEqual([
      expect.objectContaining({ playerId: joined.playerId, name: "Dave" }),
    ]);

    await ok(
      z.object({ ok: z.literal(true) }),
      callTool("leave_table", me, {
        sessionId,
        encounterId: joined.encounterId,
        expectedVersion: seated.players[0]?.encounterVersion,
      }),
    );
    // 退卓済みの区間をもう一度退卓させても変わらない
    expect(
      await failed(
        callTool("leave_table", me, {
          sessionId,
          encounterId: joined.encounterId,
          expectedVersion: seated.players[0]?.encounterVersion,
        }),
      ),
    ).toMatchObject({ status: 409 });

    const left = await ok(table, callTool("get_current_table", me, {}));
    expect(left.players).toEqual([]);
    await ok(
      z.object({ ok: z.literal(true) }),
      callTool("finish_session", me, { sessionId, expectedVersion: left.session?.version }),
    );
    expect(await ok(table, callTool("get_current_table", me, {}))).toEqual({
      session: null,
      players: [],
    });

    const detail = await ok(
      z.object({
        session: z.object({ endedAt: z.string().nullable() }),
        encounters: z.array(
          z.object({ playerName: z.string().nullable(), leftAt: z.string().nullable() }),
        ),
      }),
      callTool("get_session", me, { sessionId }),
    );
    expect(detail.session.endedAt).toMatch(/\+09:00$/);
    expect(detail.encounters).toEqual([
      expect.objectContaining({ playerName: "Dave", leftAt: expect.stringMatching(/\+09:00$/) }),
    ]);
  });
});
