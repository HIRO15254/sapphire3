import { describe, expect, it } from "vite-plus/test";
import { createNote } from "../src/server/notes";
import {
  createPlayer,
  createTagForPlayer,
  getPlayerDetail,
  listPlayers,
  renamePlayer,
  setTag,
} from "../src/server/players";
import { createTag, updateTag } from "../src/server/settings";
import { createVenue } from "../src/server/venues";
import { createNoteSchema } from "../src/shared/schemas";
import { useTestDb } from "./helpers/db";

const options = { tab: "observations", cursor: null, timezone: "UTC" } satisfies Parameters<
  typeof getPlayerDetail
>[2];
describe("人物とタグ", () => {
  const t = useTestDb();
  it("150人を入卓候補として取得し、タグもパラメーター上限内で返す", async () => {
    const owner = await t.newOwner();
    await t.query(
      `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<150)
      INSERT INTO players(owner_id,id,name) SELECT ?,printf('p%03d',i),NULL FROM seq`,
      owner,
    );
    await createTag(owner, {
      id: "tag",
      name: "候補",
      category: null,
      color: "blue",
    });
    await t.query(
      "INSERT INTO taggings(owner_id,player_id,tag_id) SELECT owner_id,id,'tag' FROM players WHERE owner_id=?",
      owner,
    );
    const page = await listPlayers(owner, { limit: 200 });
    expect(page.items).toHaveLength(150);
    expect(
      page.items.every((player) => player.tagIds.length === 1 && player.tagIds[0] === "tag"),
    ).toBe(true);
    expect(page.nextCursor).toBeNull();
    const first = await listPlayers(owner, { limit: 100 });
    const second = await listPlayers(owner, { cursor: first.nextCursor, limit: 100 });
    expect(second.items.map((player) => player.id)).toEqual(
      page.items.slice(100).map((player) => player.id),
    );
    expect(second.nextCursor).toBeNull();
  });
  it("直近の同卓順にページングし、同卓歴なしは後ろで集計がnullになる", async () => {
    const owner = await t.newOwner();
    await createVenue(owner, { id: "v", name: "店" });
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s','v',1000,10000)",
      owner,
    );
    for (const id of ["p1", "p2", "p3", "p4"]) {
      await createPlayer(owner, { id, name: null });
    }
    await t.query(
      "INSERT INTO encounters(owner_id,id,session_id,player_id,joined_at,left_at,clue) VALUES(?,'e1','s','p1',2000,3000,'奥の卓')",
      owner,
    );
    await t.query(
      "INSERT INTO encounters(owner_id,id,session_id,player_id,joined_at,left_at) VALUES(?,'e2','s','p1',5000,7000)",
      owner,
    );
    await t.query(
      "INSERT INTO encounters(owner_id,id,session_id,player_id,joined_at) VALUES(?,'e3','s','p2',5000)",
      owner,
    );
    const page1 = await listPlayers(owner, { limit: 2 });
    expect(page1.items.map((row) => row.id)).toEqual(["p2", "p1"]);
    expect(page1.items[0]?.last).toEqual({ venueName: "店", joinedAt: 5000, clue: null });
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await listPlayers(owner, { limit: 2, cursor: page1.nextCursor });
    expect(page2.items.map((row) => row.id)).toEqual(["p4", "p3"]);
    expect(page2.nextCursor).toBeNull();
    const detail = await getPlayerDetail(owner, "p1", { ...options, tab: "encounters" });
    expect(detail.totalMs).toBe(3000);
    expect(detail.sessionCount).toBe(1);
    expect(detail.encounters.map((row) => row.id)).toEqual(["e2", "e1"]);
    expect(detail.encounters[0]?.leftAt).toBe(7000);
    expect(detail.encounters[0]?.effectiveLeftAt).toBe(7000);
    const noHistory = await getPlayerDetail(owner, "p3", options);
    expect(noHistory.totalMs).toBeNull();
    expect(noHistory.sessionCount).toBeNull();
    const inherited = await getPlayerDetail(owner, "p2", { ...options, tab: "encounters" });
    expect(inherited.encounters[0]).toMatchObject({
      leftAt: null,
      effectiveLeftAt: 10_000,
      durationMs: 5000,
    });
  });
  it("人物詳細の観測・同卓もキー順でページングし、同卓に観測を持たせない", async () => {
    const owner = await t.newOwner();
    await createPlayer(owner, { id: "p", name: "相手" });
    await createVenue(owner, { id: "v", name: "店" });
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s','v',0,1000)",
      owner,
    );
    await t.query(
      `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<51)
      INSERT INTO encounters(owner_id,id,player_id,session_id,joined_at,left_at)
      SELECT ?,printf('e%03d',i),'p','s',i*2,i*2+1 FROM seq`,
      owner,
    );
    await t.query(
      `INSERT INTO player_notes(owner_id,id,player_id,markdown,created_at,updated_at)
      SELECT owner_id,id||'n',player_id,'観測',1000,1000 FROM encounters WHERE owner_id=?`,
      owner,
    );
    const first = await getPlayerDetail(owner, "p", { ...options, tab: "encounters" });
    expect(first.encounters).toHaveLength(50);
    expect(first.encounters[0]).toMatchObject({ id: "e051" });
    expect(first.encounters[0]).not.toHaveProperty("notes");
    const next = await getPlayerDetail(owner, "p", {
      ...options,
      tab: "encounters",
      cursor: first.nextCursor,
    });
    expect(next.encounters.map((row) => row.id)).toEqual(["e001"]);
    expect(next.nextCursor).toBeNull();
    const observations = await getPlayerDetail(owner, "p", options);
    expect(observations.observations).toHaveLength(50);
    const remaining = await getPlayerDetail(owner, "p", {
      ...options,
      cursor: observations.nextCursor,
    });
    expect(remaining.observations.map((row) => row.id)).toEqual(["e001n"]);
    expect(remaining.nextCursor).toBeNull();
  });

  it("タグの作成・更新で関係を保持し、付与と解除は同じ指定を繰り返せる", async () => {
    const owner = await t.newOwner();
    await createPlayer(owner, { id: "p", name: null });
    await createTag(owner, {
      id: "t1",
      name: "同名",
      category: null,
      color: "red",
    });
    // 名前は一意ではない。同じ名前でも別IDの定義を保持する。
    await createTag(owner, {
      id: "t2",
      name: "同名",
      category: null,
      color: "blue",
    });
    await setTag(owner, "p", { tagId: "t1", attached: true });
    await setTag(owner, "p", { tagId: "t1", attached: true });
    await updateTag(owner, {
      tagId: "t1",
      expectedVersion: 1,
      name: "変更後",
      category: "分類",
      color: "green",
    });
    const detail = await getPlayerDetail(owner, "p", options);
    expect(detail.tagIds).toEqual(["t1"]);
    expect(detail.tags.find((row) => row.id === "t1")).toMatchObject({
      name: "変更後",
      version: 2,
      category: "分類",
      color: "green",
    });
    expect((await listPlayers(owner, {})).items[0]?.tagIds).toEqual(["t1"]);
    await setTag(owner, "p", { tagId: "t1", attached: false });
    await setTag(owner, "p", { tagId: "t1", attached: false });
    expect((await getPlayerDetail(owner, "p", options)).tagIds).toEqual([]);
  });
  it("タグを作ってそのまま付け、人物がいなければタグも作らない", async () => {
    const owner = await t.newOwner();
    const other = await t.newOwner();
    await createPlayer(owner, { id: "p", name: null });
    const input = {
      id: "new",
      name: "新規",
      category: null,
      color: "teal",
    } as const;
    await createTagForPlayer(owner, { ...input, playerId: "p" });
    const detail = await getPlayerDetail(owner, "p", options);
    expect(detail.tagIds).toEqual(["new"]);
    expect(detail.tags.find((row) => row.id === "new")).toMatchObject({
      name: "新規",
      color: "teal",
    });
    // 応答が不明なときの再送は、二重に作らず競合にする。
    await expect(createTagForPlayer(owner, { ...input, playerId: "p" })).rejects.toMatchObject({
      status: 409,
    });
    // 他人の人物・存在しない人物には付けられず、タグだけが残ることもない。
    await expect(
      createTagForPlayer(other, { ...input, id: "orphan", playerId: "p" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createTagForPlayer(owner, { ...input, id: "orphan", playerId: "missing" }),
    ).rejects.toMatchObject({ status: 404 });
    expect(await t.query("SELECT id FROM tags WHERE id='orphan'")).toEqual([]);
  });
  it("改名は同名人物を統合せず、観測とまとめを分け、他人のIDは404にする", async () => {
    const owner = await t.newOwner();
    const other = await t.newOwner();
    await createPlayer(owner, { id: "p", name: null });
    await createPlayer(owner, { id: "q", name: "相手" });
    await renamePlayer(owner, "p", { expectedVersion: 1, name: "相手" });
    for (const kind of ["summary", "observation"]) {
      await createNote(
        owner,
        { scope: "player", targetId: "p" },
        createNoteSchema.parse({
          id: kind,
          expectedUserId: owner,
          target: { kind, targetId: "p" },
          markdown: kind,
          observedAt: null,
          createdAt: 1000,
        }),
      );
    }
    const detail = await getPlayerDetail(owner, "p", options);
    expect(detail.summary?.markdown).toBe("summary");
    expect(detail.observations.map((row) => row.id)).toEqual(["observation"]);
    expect((await listPlayers(owner, {})).items).toHaveLength(2);
    await expect(
      renamePlayer(owner, "p", { expectedVersion: 1, name: "古い改名" }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(getPlayerDetail(other, "p", options)).rejects.toMatchObject({ status: 404 });
    await expect(
      renamePlayer(other, "p", { expectedVersion: 2, name: null }),
    ).rejects.toMatchObject({ status: 404 });
    await createTag(other, {
      id: "otherTag",
      name: "別人のタグ",
      category: null,
      color: "red",
    });
    await expect(setTag(owner, "p", { tagId: "otherTag", attached: true })).rejects.toMatchObject({
      status: 404,
    });
    await expect(setTag(other, "p", { tagId: "otherTag", attached: false })).rejects.toMatchObject({
      status: 404,
    });
  });
});
