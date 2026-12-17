import { describe, expect, it, vi } from "vite-plus/test";
import { all, run } from "../src/server/d1";
import {
  addEncounter,
  correctEncounter,
  correctSession,
  finishSession,
  getHome,
  getSessionDetail,
  joinTable,
  leaveTable,
  listSessions,
  moveSeat,
  setSeats,
  startSession,
} from "../src/server/sessions";
import { useTestDb } from "./helpers/db";

vi.mock("../src/server/players", () => ({
  listPlayers: vi.fn(async () => ({ items: [], nextCursor: null })),
}));
vi.mock("../src/server/settings", () => ({
  listTags: vi.fn(async () => []),
  getHighlights: vi.fn(async () => ({ scope: "player", version: null, highlights: [] })),
}));

async function session(id: string, sid = "s", start = 1000, end: number | null = 10_000) {
  await run(
    "INSERT INTO play_sessions (owner_id, id, venue_id, started_at, ended_at) VALUES (?1, ?2, 'v', ?3, ?4)",
    id,
    sid,
    start,
    end,
  );
}
async function player(id: string, pid = "p") {
  await run("INSERT INTO players (owner_id, id, name) VALUES (?1, ?2, ?2)", id, pid);
}

describe("セッションと同卓履歴", () => {
  const t = useTestDb();
  async function owner() {
    const id = await t.newOwner();
    await run("INSERT INTO venues (owner_id, id, name) VALUES (?1, 'v', '店')", id);
    return id;
  }
  const existing = { kind: "existing", id: "p" } satisfies { kind: "existing"; id: string };

  it("未開始は店舗候補だけを返し、二重開始で既存の卓を終了しない", async () => {
    const id = await owner();
    expect(await getHome(id)).toMatchObject({
      current: null,
      venues: [{ id: "v" }],
      tags: [],
      candidates: [],
      highlights: { highlights: [], version: null },
    });
    await startSession(id, { sessionId: "s", venueId: "v" });
    await expect(startSession(id, { sessionId: "other", venueId: "v" })).rejects.toMatchObject({
      status: 409,
    });
    expect(await getHome(id)).toMatchObject({
      current: { session: { id: "s" }, players: [] },
      venues: [],
    });
  });

  it("既存・新規・Anonymous の入卓と二重入卓の拒否、退卓、終了を記録する", async () => {
    const id = await owner();
    await player(id);
    await startSession(id, { sessionId: "s", venueId: "v" });
    await joinTable(id, {
      sessionId: "s",
      sessionVersion: 1,
      encounterId: "e",
      player: existing,
      clue: null,
    });
    await joinTable(id, {
      sessionId: "s",
      sessionVersion: 1,
      encounterId: "new",
      player: { kind: "new", id: "named", name: "新人" },
      clue: null,
    });
    await joinTable(id, {
      sessionId: "s",
      sessionVersion: 1,
      encounterId: "anon",
      player: { kind: "new", id: "unknown", name: null },
      clue: "赤い帽子",
    });
    await expect(
      joinTable(id, {
        sessionId: "s",
        sessionVersion: 1,
        encounterId: "duplicate",
        player: existing,
        clue: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const home = await getHome(id);
    const current = home.current;
    if (!current) {
      throw new Error("卓がありません");
    }
    expect(current.players.map((p) => p.name)).toEqual(["p", "新人", null]);
    const p = current.players.find((row) => row.playerId === "p");
    if (!p) {
      throw new Error("人物がありません");
    }
    expect(p.totalMs).toBe(p.asOf - p.joinedAt);
    expect(p.sessionCount).toBe(1);
    await leaveTable(id, { sessionId: "s", encounterId: "e", expectedVersion: 1 });
    const left = await all<{ leftAt: number }>(
      "SELECT left_at AS leftAt FROM encounters WHERE owner_id = ?1 AND id = 'e'",
      id,
    );
    await expect(
      correctEncounter(id, "s", {
        encounterId: "e",
        expectedVersion: 1,
        sessionVersion: 1,
        playerId: "p",
        joinedAt: p.joinedAt,
        leftAt: null,
        clue: "古い画面",
        seat: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await finishSession(id, { sessionId: "s", expectedVersion: 1 });
    expect((await getHome(id)).current).toBeNull();
    const detail = await getSessionDetail(id, "s", "UTC");
    expect(detail.encounters.find((row) => row.id === "e")?.leftAt).toBe(left[0]?.leftAt);
    expect(detail.encounters.find((row) => row.id === "anon")).toMatchObject({
      leftAt: null,
      effectiveLeftAt: detail.session.endedAt,
    });
  });

  it("確認例の合計は区間の和で、再入卓はセッション数を増やさず訂正が反映される", async () => {
    const id = await owner();
    const hour = 3_600_000;
    await session(id, "past", 0, hour);
    await session(id, "s", 18 * hour, 21 * hour);
    for (const pid of ["A", "B", "C", "D", "E"]) {
      await player(id, pid);
    }
    const add = async (sid: string, eid: string, pid: string, start: number, end: number | null) =>
      addEncounter(id, sid, {
        sessionVersion: 1,
        encounterId: eid,
        player: { kind: "existing", id: pid },
        joinedAt: start,
        leftAt: end,
        clue: null,
      });
    await add("past", "a0", "A", 0, null);
    await add("s", "a1", "A", 18 * hour, 18.75 * hour);
    await add("s", "a2", "A", 19.25 * hour, null);
    await add("s", "b", "B", 18.5 * hour, null);
    await add("s", "c", "C", (19 + 5 / 60) * hour, (19 + 25 / 60) * hour);
    const totals = () =>
      all<{ player_id: string; total_ms: number; session_count: number }>(
        "SELECT player_id, total_ms, session_count FROM v_player_totals WHERE owner_id = ?1 ORDER BY player_id",
        id,
      );
    expect(await totals()).toEqual([
      { player_id: "A", total_ms: 3.5 * hour, session_count: 2 },
      { player_id: "B", total_ms: 2.5 * hour, session_count: 1 },
      { player_id: "C", total_ms: 20 * 60_000, session_count: 1 },
    ]);
    await correctEncounter(id, "s", {
      encounterId: "a2",
      expectedVersion: 1,
      sessionVersion: 1,
      playerId: "A",
      joinedAt: 19.75 * hour,
      leftAt: null,
      clue: null,
      seat: null,
    });
    expect((await totals())[0]).toMatchObject({ total_ms: 3 * hour, session_count: 2 });
    await add("s", "d", "D", 19 * hour + 10 * 60_000, 19 * hour + 40 * 60_000);
    await run(
      "INSERT INTO player_notes (owner_id, id, player_id, markdown, created_at, updated_at) VALUES (?1, 'observation', 'D', '観測', 1, 1)",
      id,
    );
    await run(
      "INSERT INTO player_notes (owner_id, id, player_id, is_summary, markdown, created_at, updated_at) VALUES (?1, 'summary', 'D', 1, 'まとめ', 1, 1)",
      id,
    );
    await correctEncounter(id, "s", {
      encounterId: "d",
      expectedVersion: 1,
      sessionVersion: 1,
      playerId: "E",
      joinedAt: 19 * hour + 10 * 60_000,
      leftAt: 19 * hour + 40 * 60_000,
      clue: null,
      seat: null,
    });
    expect(
      await all(
        "SELECT id, player_id, version FROM player_notes WHERE owner_id = ?1 ORDER BY id",
        id,
      ),
    ).toEqual([
      { id: "observation", player_id: "D", version: 1 },
      { id: "summary", player_id: "D", version: 1 },
    ]);
    expect((await totals()).find((row) => row.player_id === "E")?.total_ms).toBe(30 * 60_000);
  });

  it("区間を別セッションに移してもセッションのメモは元のセッションに残る", async () => {
    const id = await owner();
    await session(id);
    await session(id, "dest", 1000, 10_000);
    await player(id);
    await addEncounter(id, "s", {
      sessionVersion: 1,
      encounterId: "e",
      player: existing,
      joinedAt: 2000,
      leftAt: 4000,
      clue: null,
    });
    await run(
      "INSERT INTO player_notes (owner_id, id, player_id, markdown, created_at, updated_at) VALUES (?1, 'n', 'p', '本文', 1, 1)",
      id,
    );
    await run(
      "INSERT INTO session_notes (owner_id, id, session_id, markdown, created_at, updated_at) VALUES (?1, 'sn', 's', 'セッション', 1, 1)",
      id,
    );
    await correctEncounter(id, "s", {
      encounterId: "e",
      expectedVersion: 1,
      sessionVersion: 1,
      playerId: "p",
      joinedAt: 2000,
      leftAt: 4000,
      clue: "手掛かり",
      seat: null,
      destination: { sessionId: "dest", version: 1 },
    });
    expect((await getSessionDetail(id, "s", "UTC")).encounters).toEqual([]);
    const detail = await getSessionDetail(id, "dest", "UTC");
    expect(detail.notes).toEqual([]);
    expect(
      await all("SELECT player_id, version FROM player_notes WHERE owner_id = ?1", id),
    ).toEqual([{ player_id: "p", version: 1 }]);
    expect((await getSessionDetail(id, "s", "UTC")).notes).toMatchObject([{ id: "sn" }]);
  });

  it("セッション外・未来・逆順・重複と版不一致を拒否し、新規人物だけを残さない", async () => {
    const id = await owner();
    await session(id);
    await player(id);
    await addEncounter(id, "s", {
      sessionVersion: 1,
      encounterId: "e",
      player: existing,
      joinedAt: 2000,
      leftAt: 5000,
      clue: null,
    });
    await expect(
      correctSession(id, "s", {
        expectedVersion: 1,
        venueId: "v",
        startedAt: 3000,
        endedAt: 10_000,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      correctSession(id, "s", {
        expectedVersion: 2,
        venueId: "v",
        startedAt: 1000,
        endedAt: 10_000,
      }),
    ).rejects.toMatchObject({ status: 409 });
    for (const [start, end] of [
      [500, 1000],
      [4000, 6000],
      [6000, 5000],
      [Date.now() + 60_000, null],
    ]) {
      await expect(
        addEncounter(id, "s", {
          sessionVersion: 1,
          encounterId: "bad",
          player: existing,
          joinedAt: start ?? 0,
          leftAt: end ?? null,
          clue: null,
        }),
      ).rejects.toMatchObject({ status: 409 });
    }
    await expect(
      addEncounter(id, "s", {
        sessionVersion: 1,
        encounterId: "bad",
        player: { kind: "new", id: "orphan", name: null },
        joinedAt: 0,
        leftAt: 9000,
        clue: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await all("SELECT id FROM players WHERE owner_id = ?1 AND id = 'orphan'", id)).toEqual(
      [],
    );
    await expect(
      joinTable(id, {
        sessionId: "s",
        sessionVersion: 2,
        encounterId: "bad",
        player: { kind: "new", id: "stale", name: null },
        clue: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await all("SELECT id FROM players WHERE owner_id = ?1 AND id = 'stale'", id)).toEqual(
      [],
    );
    // 終了と次の開始は同時刻でよい。
    await addEncounter(id, "s", {
      sessionVersion: 1,
      encounterId: "next",
      player: existing,
      joinedAt: 5000,
      leftAt: null,
      clue: null,
    });
  });

  it("終了を取り消すと再開し、別の進行中セッションがあれば拒否する", async () => {
    const id = await owner();
    await session(id);
    await correctSession(id, "s", {
      expectedVersion: 1,
      venueId: "v",
      startedAt: 1000,
      endedAt: null,
    });
    expect((await getHome(id)).current?.session.id).toBe("s");
    await finishSession(id, { sessionId: "s", expectedVersion: 2, endedAt: 10_000 });
    await startSession(id, { sessionId: "other", venueId: "v" });
    await expect(
      correctSession(id, "s", { expectedVersion: 3, venueId: "v", startedAt: 1000, endedAt: null }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("存在しないIDと他人のIDは404になる", async () => {
    const id = await owner();
    const other = await owner();
    await session(other);
    await player(other);
    for (const sid of ["s", "missing"]) {
      await expect(getSessionDetail(id, sid, "UTC")).rejects.toMatchObject({ status: 404 });
      await expect(finishSession(id, { sessionId: sid, expectedVersion: 1 })).rejects.toMatchObject(
        { status: 404 },
      );
      await expect(
        correctSession(id, sid, { expectedVersion: 1, venueId: "v", startedAt: 1, endedAt: 2 }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        joinTable(id, {
          sessionId: sid,
          sessionVersion: 1,
          encounterId: "e",
          player: existing,
          clue: null,
        }),
      ).rejects.toMatchObject({ status: 404 });
    }
    await expect(startSession(id, { sessionId: "new", venueId: "missing" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("席を区間ごとに記録し、埋まった席を拒否し、席の移動で区間を分ける", async () => {
    const id = await owner();
    await player(id);
    await startSession(id, { sessionId: "s", venueId: "v" });
    await setSeats(id, { sessionId: "s", expectedVersion: 1, seatCount: 6, selfSeat: 1 });
    const join = (encounterId: string, playerId: string, seat: number | null) =>
      joinTable(id, {
        sessionId: "s",
        sessionVersion: 2,
        encounterId,
        player: playerId === "p" ? existing : { kind: "new", id: playerId, name: playerId },
        clue: null,
        seat,
      });
    await join("e", "p", 3);
    // 埋まった席・自分の席・席数の外には座れない。新規人物だけが残ることもない。
    for (const seat of [3, 1, 7]) {
      await expect(join("x", "x", seat)).rejects.toMatchObject({ status: 409 });
    }
    await join("eq", "q", 4);
    await join("er", "r", null);
    expect(await all("SELECT id FROM players WHERE owner_id = ?1 ORDER BY id", id)).toEqual([
      { id: "p" },
      { id: "q" },
      { id: "r" },
    ]);
    // 人が座っている席は、席数から外せず、自分の席にもできない。
    await expect(
      setSeats(id, { sessionId: "s", expectedVersion: 2, seatCount: 3, selfSeat: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      setSeats(id, { sessionId: "s", expectedVersion: 2, seatCount: 6, selfSeat: 4 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      setSeats(id, { sessionId: "s", expectedVersion: 1, seatCount: 6, selfSeat: null }),
    ).rejects.toMatchObject({ status: 409 });

    const move = (
      encounterId: string,
      expectedVersion: number,
      newEncounterId: string,
      seat: number,
    ) => moveSeat(id, { sessionId: "s", encounterId, expectedVersion, newEncounterId, seat });
    await expect(move("e", 1, "e2", 4)).rejects.toMatchObject({ status: 409 });
    await expect(move("e", 9, "e2", 5)).rejects.toMatchObject({ status: 409 });
    await move("e", 1, "e2", 5);
    type Row = { id: string; seat: number | null; joinedAt: number; leftAt: number | null };
    const intervals = () =>
      all<Row>(
        `SELECT id, seat, joined_at AS joinedAt, left_at AS leftAt FROM encounters
        WHERE owner_id = ?1 AND player_id = ?2 ORDER BY joined_at, left_at IS NULL, id`,
        id,
        "p",
      );
    const [before, after] = await intervals();
    // 3番席の区間が閉じ、同じ時刻から5番席の区間が始まる。
    expect(before).toMatchObject({ id: "e", seat: 3 });
    expect(after).toMatchObject({ id: "e2", seat: 5, leftAt: null, joinedAt: before?.leftAt });
    // 席が未設定の区間は、分けずに席を決める。
    await move("er", 1, "er2", 2);
    expect(
      await all("SELECT id, seat FROM encounters WHERE owner_id = ?1 AND player_id = 'r'", id),
    ).toEqual([{ id: "er", seat: 2 }]);

    const current = (await getHome(id)).current;
    expect(current?.session).toMatchObject({ seatCount: 6, selfSeat: 1, version: 2 });
    expect(
      current?.players.map((row) => [row.playerId, row.encounterId, row.seat, row.sessionCount]),
    ).toEqual([
      ["q", "eq", 4, 1],
      ["r", "er", 2, 1],
      ["p", "e2", 5, 1],
    ]);
    const detail = await getSessionDetail(id, "s", "UTC");
    expect(detail.encounters.filter((row) => row.playerId === "p").map((row) => row.seat)).toEqual([
      3, 5,
    ]);

    // 退卓した区間を古い画面から移そうとしても、続きの区間を作らない。
    await leaveTable(id, { sessionId: "s", encounterId: "eq", expectedVersion: 1 });
    await expect(move("eq", 1, "eq2", 6)).rejects.toMatchObject({ status: 409 });
    expect(await all("SELECT id FROM encounters WHERE owner_id = ?1 AND id = 'eq2'", id)).toEqual(
      [],
    );
    // 空いた席には別の人が座れる。
    await join("es", "s2", 4);
  });

  it("開始が同時刻でもページ間で重複や取りこぼしがない", async () => {
    const id = await owner();
    for (let i = 0; i < 51; i++) {
      await session(id, `卓${String(i).padStart(2, "0")}`);
    }
    const page = await listSessions(id, null);
    expect(page.items).toHaveLength(50);
    const next = await listSessions(id, page.nextCursor);
    expect(next.items.map((row) => row.id)).toEqual(["卓00"]);
    expect(next.nextCursor).toBeNull();
    expect(new Set([...page.items, ...next.items].map((row) => row.id)).size).toBe(51);
  });
});
