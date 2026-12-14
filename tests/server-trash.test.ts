import { describe, expect, it, vi } from "vite-plus/test";
import { all, run } from "../src/server/d1";
import { correctSession, getSessionDetail } from "../src/server/sessions";
import { deleteRecord, listTrash, restoreRecord } from "../src/server/trash";
import { useTestDb } from "./helpers/db";

vi.mock("../src/server/players", () => ({
  listPlayers: vi.fn(async () => ({ items: [], nextCursor: null })),
}));
vi.mock("../src/server/settings", () => ({
  listTags: vi.fn(async () => []),
  getHighlights: vi.fn(async () => ({ scope: "player", version: null, highlights: [] })),
}));

const totals = (id: string) =>
  all<{ total_ms: number }>("SELECT total_ms FROM v_player_totals WHERE owner_id = ?1", id);

describe("削除と復元", () => {
  const t = useTestDb();
  async function setup(end: number | null = 10_000) {
    const id = await t.newOwner();
    await run("INSERT INTO venues (owner_id, id, name) VALUES (?1, 'v', '店')", id);
    await run(
      "INSERT INTO play_sessions (owner_id, id, venue_id, started_at, ended_at) VALUES (?1, 's', 'v', 1000, ?2)",
      id,
      end,
    );
    await run("INSERT INTO players (owner_id, id, name) VALUES (?1, 'p', '相手')", id);
    await run(
      "INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at) VALUES (?1, 'e', 's', 'p', 2000)",
      id,
    );
    await run(
      "INSERT INTO notes (owner_id, id, player_id, encounter_id, markdown, edit_group, created_at, updated_at) VALUES (?1, 'n', 'p', 'e', '観測本文', 'g', 1, 1)",
      id,
    );
    return id;
  }
  it("セッション削除は区間をまとめて隠すが、メモや区間の削除状態は変えない", async () => {
    const id = await setup();
    await deleteRecord(id, { kind: "session", id: "s", expectedVersion: 1 });
    expect(await totals(id)).toEqual([]);
    await expect(getSessionDetail(id, "s", "UTC")).rejects.toMatchObject({ status: 404 });
    expect(await all("SELECT deleted_at FROM encounters WHERE owner_id = ?1", id)).toEqual([
      { deleted_at: null },
    ]);
    expect(await all("SELECT markdown FROM notes WHERE owner_id = ?1", id)).toEqual([
      { markdown: "観測本文" },
    ]);
    const trash = await listTrash(id, null, "UTC");
    expect(trash.items).toMatchObject([
      { kind: "session", id: "s", version: 2, session: { startedAt: 1000, endedAt: 10_000 } },
    ]);
    await restoreRecord(id, { kind: "session", id: "s", expectedVersion: 2 });
    expect(await totals(id)).toEqual([{ total_ms: 8000 }]);
  });

  it("セッション復元の時刻訂正は区間と一括で検証され、失敗時は削除状態を維持する", async () => {
    const id = await setup();
    await deleteRecord(id, { kind: "session", id: "s", expectedVersion: 1 });
    await expect(
      restoreRecord(id, {
        kind: "session",
        id: "s",
        expectedVersion: 2,
        correction: { start: 3000, end: 5000 },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await listTrash(id, null, "UTC")).items[0]?.version).toBe(2);
    await restoreRecord(id, {
      kind: "session",
      id: "s",
      expectedVersion: 2,
      correction: { start: 1500, end: 5000 },
    });
    expect(await totals(id)).toEqual([{ total_ms: 3000 }]);
    expect((await getSessionDetail(id, "s", "UTC")).session).toMatchObject({
      startedAt: 1500,
      endedAt: 5000,
      version: 3,
    });
  });

  it("未終了セッションは削除時刻で止まり、訂正なしの翌日復元でも再開しない", async () => {
    const id = await setup(null);
    await deleteRecord(id, { kind: "session", id: "s", expectedVersion: 1 });
    const item = (await listTrash(id, null, "UTC")).items[0];
    expect(item?.session?.endedAt).toBe(item?.deletedAt);
    await restoreRecord(id, { kind: "session", id: "s", expectedVersion: 2 });
    const detail = await getSessionDetail(id, "s", "UTC");
    expect(detail.session.endedAt).toBe(item?.deletedAt);
    expect(detail.encounters[0]?.effectiveLeftAt).toBe(item?.deletedAt);
  });

  it("区間削除でその区間だけ止まり、親が削除中なら復元を拒否する", async () => {
    const id = await setup(null);
    await deleteRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 });
    const item = (await listTrash(id, null, "UTC")).items[0];
    expect(item?.encounter?.leftAt).toBe(item?.deletedAt);
    await deleteRecord(id, { kind: "session", id: "s", expectedVersion: 1 });
    await expect(
      restoreRecord(id, { kind: "encounter", id: "e", expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await listTrash(id, null, "UTC")).items.find((row) => row.kind === "encounter")?.encounter
        ?.sessionDeleted,
    ).toBe(true);
    await restoreRecord(id, { kind: "session", id: "s", expectedVersion: 2 });
    await restoreRecord(id, {
      kind: "encounter",
      id: "e",
      expectedVersion: 2,
      correction: { start: 3000, end: 5000 },
    });
    expect(await totals(id)).toEqual([{ total_ms: 2000 }]);
  });

  it("復元と同時に時刻を訂正でき、同卓の再開には明示の指定が必要", async () => {
    const id = await setup(null);
    await deleteRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 });
    await expect(
      restoreRecord(id, {
        kind: "encounter",
        id: "e",
        expectedVersion: 2,
        correction: { start: 2000, end: null },
      }),
    ).rejects.toMatchObject({ status: 409 });
    await restoreRecord(id, {
      kind: "encounter",
      id: "e",
      expectedVersion: 2,
      correction: { start: 3000, end: null, resume: true },
    });
    const detail = await getSessionDetail(id, "s", "UTC");
    expect(detail.encounters[0]).toMatchObject({
      joinedAt: 3000,
      leftAt: null,
      effectiveLeftAt: null,
    });
    expect(detail.encounters[0]?.durationMs).toBe(detail.asOf - 3000);
    await deleteRecord(id, { kind: "session", id: "s", expectedVersion: 1 });
    await restoreRecord(id, {
      kind: "session",
      id: "s",
      expectedVersion: 2,
      correction: { start: 1000, end: null },
    });
    expect((await getSessionDetail(id, "s", "UTC")).session.endedAt).toBeNull();
  });

  it("セッション再開で削除中の区間や人物を再開せず、復元後も旧終了を維持する", async () => {
    const id = await setup();
    await run("INSERT INTO players (owner_id, id) VALUES (?1, 'p2')", id);
    await run(
      "INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at) VALUES (?1, 'e2', 's', 'p2', 3000)",
      id,
    );
    await deleteRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 });
    await deleteRecord(id, { kind: "player", id: "p2", expectedVersion: 1 });
    await correctSession(id, "s", {
      expectedVersion: 1,
      venueId: "v",
      startedAt: 1000,
      endedAt: null,
    });
    await restoreRecord(id, { kind: "encounter", id: "e", expectedVersion: 3 });
    await restoreRecord(id, { kind: "player", id: "p2", expectedVersion: 2 });
    expect(
      (await getSessionDetail(id, "s", "UTC")).encounters.map((row) => row.effectiveLeftAt),
    ).toEqual([10_000, 10_000]);
    expect(await totals(id)).toEqual([{ total_ms: 8000 }, { total_ms: 7000 }]);
  });

  it("削除中の区間が訂正後の親期間から外れていたら時刻入力を求める", async () => {
    const id = await setup();
    await deleteRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 });
    await correctSession(id, "s", {
      expectedVersion: 1,
      venueId: "v",
      startedAt: 1000,
      endedAt: 1500,
    });
    await correctSession(id, "s", {
      expectedVersion: 2,
      venueId: "v",
      startedAt: 1000,
      endedAt: null,
    });
    await expect(
      restoreRecord(id, { kind: "encounter", id: "e", expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    await restoreRecord(id, {
      kind: "encounter",
      id: "e",
      expectedVersion: 2,
      correction: { start: 2000, end: 4000 },
    });
    expect(await totals(id)).toEqual([{ total_ms: 2000 }]);
  });

  it("競合する復元を取り消し、版不一致と他人のIDを拒否する", async () => {
    const id = await setup();
    const other = await t.newOwner();
    await deleteRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 });
    await run(
      "INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, left_at) VALUES (?1, 'new', 's', 'p', 2000, 5000)",
      id,
    );
    await expect(
      restoreRecord(id, { kind: "encounter", id: "e", expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await listTrash(id, null, "UTC")).items.map((row) => row.id)).toEqual(["e"]);
    await expect(
      deleteRecord(id, { kind: "session", id: "s", expectedVersion: 99 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      restoreRecord(id, { kind: "encounter", id: "e", expectedVersion: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    for (const target of ["s", "missing"]) {
      await expect(
        deleteRecord(other, { kind: "session", id: target, expectedVersion: 1 }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        restoreRecord(other, { kind: "session", id: target, expectedVersion: 1 }),
      ).rejects.toMatchObject({ status: 404 });
    }
  });

  it("人物・店舗・タグ・メモも復元でき、削除済みメモの表示に対象と本文を含む", async () => {
    const id = await setup(null);
    await run("INSERT INTO tags (owner_id, id, name, color) VALUES (?1, 't', 'タグ', 'red')", id);
    await deleteRecord(id, { kind: "player", id: "p", expectedVersion: 1 });
    const departures = await all<{ left_at: number }>(
      "SELECT left_at FROM encounters WHERE owner_id = ?1",
      id,
    );
    expect(departures[0]?.left_at).toBeGreaterThan(2000);
    await deleteRecord(id, { kind: "venue", id: "v", expectedVersion: 1 });
    await deleteRecord(id, { kind: "tag", id: "t", expectedVersion: 1 });
    await deleteRecord(id, { kind: "note", id: "n", expectedVersion: 1 });
    expect((await listTrash(id, null, "UTC")).items.find((row) => row.kind === "note")?.label).toBe(
      "相手 / 観測本文",
    );
    await restoreRecord(id, { kind: "player", id: "p", expectedVersion: 2 });
    await restoreRecord(id, { kind: "venue", id: "v", expectedVersion: 2 });
    await restoreRecord(id, { kind: "tag", id: "t", expectedVersion: 2 });
    await restoreRecord(id, { kind: "note", id: "n", expectedVersion: 2 });
    expect((await listTrash(id, null, "UTC")).items).toEqual([]);
    expect(await all("SELECT left_at FROM encounters WHERE owner_id = ?1", id)).toEqual(departures);
  });

  it("削除日時が同じでも種別とIDを含むカーソルで続きが読める", async () => {
    const id = await t.newOwner();
    for (let i = 0; i < 51; i++) {
      await run(
        "INSERT INTO venues (owner_id, id, name, deleted_at) VALUES (?1, ?2, '店', 1000)",
        id,
        `店${String(i).padStart(2, "0")}`,
      );
    }
    const page = await listTrash(id, null, "UTC");
    const next = await listTrash(id, page.nextCursor, "UTC");
    expect(page.items).toHaveLength(50);
    expect(next.items.map((row) => row.id)).toEqual(["店00"]);
    expect(next.nextCursor).toBeNull();
  });
});
