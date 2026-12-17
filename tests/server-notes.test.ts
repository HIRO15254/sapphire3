import { describe, expect, it } from "vite-plus/test";
import { createNote, getNewNoteContext, getNote, saveNote } from "../src/server/notes";
import type { NoteRoute } from "../src/server/notes";
import { createPlayer, renamePlayer, setTag } from "../src/server/players";
import { createTag, saveHighlights } from "../src/server/settings";
import { createVenue, getVenueDetail } from "../src/server/venues";
import { noteScopeOf } from "../src/shared/note-scope";
import { createNoteSchema, saveNoteSchema } from "../src/shared/schemas";
import type { NoteKind } from "../src/shared/types";
import { useTestDb } from "./helpers/db";

const markdown =
  "## Preflop\n- Open 2: BTN A2o\n- Open 2.5: CO JJ\n- Open 3: BTN AA\n\n## Postflop\npotoverとdonk未観測\nx/rにbluff未観測";
function draft(ownerId: string, id = "n1", kind: NoteKind = "observation", targetId = "p1") {
  return createNoteSchema.parse({
    id,
    expectedUserId: ownerId,
    target: { kind, targetId },
    createdAt: 1000,
    observedAt: null,
    markdown,
  });
}
/** 原稿の保存先と同じ持ち主のパス。 */
function routeOf(input: { target: { kind: NoteKind; targetId: string } }): NoteRoute {
  return { scope: noteScopeOf(input.target.kind), targetId: input.target.targetId };
}
describe("メモの保存と原稿保護", () => {
  const t = useTestDb();
  async function setup() {
    const ownerId = await t.newOwner();
    await createPlayer(ownerId, { id: "p1", name: null });
    return ownerId;
  }
  async function setupSession(owner: string) {
    await createVenue(owner, { id: "v1", name: "店" });
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s1','v1',0,1000)",
      owner,
    );
  }
  it("版を進め、再送を照合する。競合では変更しない", async () => {
    const owner = await setup();
    const input = draft(owner);
    const route = routeOf(input);
    const created = await createNote(owner, route, input);
    expect(created.version).toBe(1);
    expect(await createNote(owner, route, input)).toEqual(created);
    const save = saveNoteSchema.parse({ ...input, expectedVersion: 1, markdown: "追記" });
    expect((await saveNote(owner, route, "n1", save)).version).toBe(2);
    await expect(
      saveNote(owner, route, "n1", { ...save, markdown: "古い原稿" }),
    ).rejects.toMatchObject({ status: 409 });
    // 応答を失った保存の再送（同じ内容・古い版）は、二重に保存せず確定済みとして返す。
    expect(await saveNote(owner, route, "n1", save)).toMatchObject({ id: "n1", version: 2 });
    expect((await getNote(owner, route, "n1", "UTC")).note.markdown).toBe("追記");
    expect(
      (await saveNote(owner, route, "n1", { ...save, expectedVersion: 2, markdown: "次の編集" }))
        .version,
    ).toBe(3);
    // 同じIDの初版でも、保存済みの内容と違えば確定済みとして扱わない。
    await expect(createNote(owner, route, input)).rejects.toMatchObject({ status: 409 });
    const current = (await getNote(owner, route, "n1", "UTC")).note;
    expect(current).toMatchObject({ markdown: "次の編集", version: 3, createdAt: 1000 });
    expect(await createNote(owner, route, { ...input, markdown: current.markdown })).toMatchObject({
      version: 3,
    });
  });
  it("同時に再送された初版も一度だけ作成する", async () => {
    const owner = await setup();
    const input = draft(owner);
    const route = routeOf(input);
    const results = await Promise.all([
      createNote(owner, route, input),
      createNote(owner, route, input),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(await t.query("SELECT id FROM player_notes WHERE owner_id=?", owner)).toEqual([
      { id: "n1" },
    ]);
  });

  it("本人・まとめの一意性を保護し、他人のIDを公開しない", async () => {
    const owner = await setup();
    const other = await t.newOwner();
    const input = draft(owner);
    const route = routeOf(input);
    await expect(
      createNote(owner, route, { ...input, expectedUserId: other }),
    ).rejects.toMatchObject({ status: 409 });
    await createNote(owner, route, input);
    await createNote(owner, route, draft(owner, "sum", "summary"));
    await expect(createNote(owner, route, draft(owner, "sum2", "summary"))).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      saveNote(
        owner,
        route,
        "n1",
        saveNoteSchema.parse({ ...input, expectedVersion: 1, expectedUserId: other }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(getNote(other, route, "n1", "UTC")).rejects.toMatchObject({ status: 404 });
    await expect(getNewNoteContext(other, input.target, "UTC")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      saveNote(
        other,
        route,
        "n1",
        saveNoteSchema.parse({ ...input, expectedVersion: 1, expectedUserId: other }),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("パスの持ち主と target が食い違う作成・保存は409にし、何も変更しない", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "相手" });
    await createVenue(owner, { id: "v1", name: "店" });
    const summary = draft(owner, "x", "summary");
    // 店舗のパスに人物のまとめを送る。
    await expect(
      createNote(owner, { scope: "venue", targetId: "v1" }, summary),
    ).rejects.toMatchObject({ status: 409 });
    // 同じ種類でも、パスの人物と target の人物が違う。
    await expect(
      createNote(owner, { scope: "player", targetId: "p2" }, draft(owner, "x")),
    ).rejects.toMatchObject({ status: 409 });
    expect(await t.query("SELECT id FROM player_notes WHERE owner_id=?", owner)).toEqual([]);

    const input = draft(owner);
    await createNote(owner, routeOf(input), input);
    const save = saveNoteSchema.parse({ ...input, expectedVersion: 1, markdown: "訂正" });
    await expect(
      saveNote(owner, { scope: "venue", targetId: "v1" }, "n1", save),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      saveNote(owner, { scope: "player", targetId: "p2" }, "n1", save),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await t.query(
        "SELECT player_id, version, markdown FROM player_notes WHERE owner_id=?",
        owner,
      ),
    ).toEqual([{ player_id: "p1", version: 1, markdown }]);
    // 観測日時は観測だけが持てる。
    expect(createNoteSchema.safeParse({ ...summary, observedAt: 500 }).success).toBe(false);
    expect(createNoteSchema.safeParse({ ...input, observedAt: 500 }).success).toBe(true);
  });

  it("メモはパスの持ち主のものでなければ404にする", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "相手" });
    await setupSession(owner);
    const observation = draft(owner);
    const venueNote = draft(owner, "vn", "venue", "v1");
    const sessionNote = draft(owner, "sn", "session", "s1");
    for (const input of [observation, venueNote, sessionNote]) {
      await createNote(owner, routeOf(input), input);
    }
    expect((await getNote(owner, routeOf(venueNote), "vn", "UTC")).note.target).toEqual(
      venueNote.target,
    );
    expect((await getNote(owner, routeOf(sessionNote), "sn", "UTC")).note.target).toEqual(
      sessionNote.target,
    );
    // 別の人物の下、別の種類のパスの下では同じIDでも開けない。
    for (const [route, noteId] of [
      [{ scope: "player", targetId: "p2" }, "n1"],
      [{ scope: "venue", targetId: "v1" }, "n1"],
      [{ scope: "session", targetId: "s1" }, "n1"],
      [{ scope: "player", targetId: "p1" }, "vn"],
      [{ scope: "venue", targetId: "v1" }, "sn"],
      [{ scope: "session", targetId: "s1" }, "vn"],
      [{ scope: "venue", targetId: "missing" }, "vn"],
    ] satisfies Array<[NoteRoute, string]>) {
      await expect(getNote(owner, route, noteId, "UTC")).rejects.toMatchObject({ status: 404 });
    }
  });

  it("観測は別の人物へ移せて元のパスでは開けず、まとめは移せない", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "相手" });
    const observation = createNoteSchema.parse({ ...draft(owner), observedAt: 500 });
    await createNote(owner, routeOf(observation), observation);
    const summary = draft(owner, "sum", "summary");
    await createNote(owner, routeOf(summary), summary);

    const move = saveNoteSchema.parse({
      ...observation,
      expectedVersion: 1,
      target: { kind: "observation", targetId: "p2" },
    });
    expect(await saveNote(owner, { scope: "player", targetId: "p2" }, "n1", move)).toMatchObject({
      version: 2,
    });
    const moved = (await getNote(owner, { scope: "player", targetId: "p2" }, "n1", "UTC")).note;
    expect(moved).toMatchObject({
      target: { kind: "observation", targetId: "p2" },
      targetLabel: "相手",
      observedAt: 500,
      markdown,
    });
    await expect(
      getNote(owner, { scope: "player", targetId: "p1" }, "n1", "UTC"),
    ).rejects.toMatchObject({ status: 404 });
    // 存在しない人物へは移せない。
    await expect(
      saveNote(owner, { scope: "player", targetId: "nobody" }, "n1", {
        ...move,
        expectedVersion: 2,
        target: { kind: "observation", targetId: "nobody" },
      }),
    ).rejects.toMatchObject({ status: 404 });

    // まとめは人物を変えられず、観測とまとめの種類も変えられない。
    const summarySave = saveNoteSchema.parse({ ...summary, expectedVersion: 1 });
    await expect(
      saveNote(owner, { scope: "player", targetId: "p2" }, "sum", {
        ...summarySave,
        target: { kind: "summary", targetId: "p2" },
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      saveNote(owner, { scope: "player", targetId: "p1" }, "sum", {
        ...summarySave,
        target: { kind: "observation", targetId: "p1" },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await t.query(
        "SELECT id, player_id, is_summary, version FROM player_notes WHERE owner_id=? ORDER BY id",
        owner,
      ),
    ).toEqual([
      { id: "n1", player_id: "p2", is_summary: 0, version: 2 },
      { id: "sum", player_id: "p1", is_summary: 1, version: 1 },
    ]);
  });

  it("Anonymous の改名と人物用ハイライトが観測の作成日時・店舗の原文に影響せず、関連先が削除されても開ける", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "同名" });
    await createTag(owner, {
      id: "tag",
      name: "BTN",
      category: null,
      color: "red",
    });
    await setTag(owner, "p1", { tagId: "tag", attached: true });
    const observation = draft(owner);
    await createNote(owner, routeOf(observation), observation);
    const summary = draft(owner, "summary", "summary");
    await createNote(owner, routeOf(summary), summary);
    await createVenue(owner, { id: "v1", name: "店" });
    const venueNote = draft(owner, "venue", "venue", "v1");
    await createNote(owner, routeOf(venueNote), venueNote);
    const venueRoute = routeOf(venueNote);
    const before = (await getNote(owner, venueRoute, "venue", "UTC")).note;
    await renamePlayer(owner, "p1", { expectedVersion: 1, name: "同名" });
    await saveHighlights(owner, {
      scope: "player",
      expectedVersion: null,
      highlights: [
        {
          id: "r",
          pattern: "BTN",
          mode: "literal",
          caseSensitive: true,
          enabled: true,
          color: "#ff0000",
          background: null,
          bold: false,
          italic: false,
          underline: false,
        },
      ],
    });
    await saveNote(
      owner,
      routeOf(summary),
      "summary",
      saveNoteSchema.parse({ ...summary, expectedVersion: 1, markdown: "まとめを訂正" }),
    );
    const opened = await getNote(owner, routeOf(observation), "n1", "UTC");
    expect(opened.note.createdAt).toBe(1000);
    expect(opened.note.target.targetId).toBe("p1");
    expect(opened.note.targetLabel).toBe("同名");
    expect(opened.note.markdown).toBe(markdown);
    expect(opened.highlights.highlights).toHaveLength(1);
    expect((await getNote(owner, venueRoute, "venue", "UTC")).note).toEqual(before);
    expect((await getNote(owner, venueRoute, "venue", "UTC")).highlights.highlights).toEqual([]);
    expect(await t.query("SELECT player_id FROM taggings WHERE owner_id=?", owner)).toEqual([
      { player_id: "p1" },
    ]);
    await t.query("UPDATE players SET deleted_at=6000 WHERE owner_id=? AND id='p1'", owner);
    expect((await getNote(owner, routeOf(observation), "n1", "UTC")).note.targetLabel).toBe("同名");
    expect((await getVenueDetail(owner, "v1", null)).notes.items[0]?.id).toBe("venue");
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s1','v1',0,1000)",
      owner,
    );
    const sessionNote = draft(owner, "session", "session", "s1");
    await createNote(owner, routeOf(sessionNote), sessionNote);
    await t.query("UPDATE play_sessions SET deleted_at=2000 WHERE owner_id=? AND id='s1'", owner);
    expect(
      (await getNote(owner, routeOf(sessionNote), "session", "Asia/Tokyo")).note.targetLabel,
    ).toBe("店 1970/01/01 09:00");
    await t.query("UPDATE venues SET deleted_at=3000 WHERE owner_id=? AND id='v1'", owner);
    expect((await getNote(owner, venueRoute, "venue", "UTC")).note.targetLabel).toBe("店");
    await expect(getVenueDetail(owner, "v1", null)).rejects.toMatchObject({ status: 404 });
  });
});
