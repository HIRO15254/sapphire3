import { describe, expect, it } from "vite-plus/test";
import {
  createNote,
  getNewNoteContext,
  getNote,
  getNoteHistory,
  listNotes,
  saveNote,
} from "../src/server/notes";
import { createPlayer, renamePlayer, setTag } from "../src/server/players";
import { createTag, saveHighlights } from "../src/server/settings";
import { createVenue, getVenueDetail } from "../src/server/venues";
import { createNoteSchema, saveNoteSchema } from "../src/shared/schemas";
import { useTestDb } from "./helpers/db";

const markdown =
  "## Preflop\n- Open 2: BTN A2o\n- Open 2.5: CO JJ\n- Open 3: BTN AA\n\n## Postflop\npotoverとdonk未観測\nx/rにbluff未観測";
function draft(
  ownerId: string,
  id = "n1",
  kind: "observation" | "summary" | "venue" = "observation",
  targetId = "p1",
) {
  return createNoteSchema.parse({
    id,
    expectedUserId: ownerId,
    target: { kind, targetId },
    createdAt: 1000,
    observedAt: null,
    markdown,
    editGroup: "g1",
  });
}
describe("メモの保存と原稿保護", () => {
  const t = useTestDb();
  async function setup() {
    const ownerId = await t.newOwner();
    await createPlayer(ownerId, { id: "p1", name: null });
    return ownerId;
  }
  it("版を進め、同じ編集はまとめ、別の編集の過去本文を取得する。競合では変更しない", async () => {
    const owner = await setup();
    const input = draft(owner);
    const created = await createNote(owner, input);
    expect(created.version).toBe(1);
    expect(await createNote(owner, input)).toEqual(created);
    const save = saveNoteSchema.parse({
      ...input,
      expectedVersion: 1,
      markdown: "追記",
      editGroup: "g1",
    });
    expect((await saveNote(owner, "n1", save)).version).toBe(2);
    expect(
      (await getNoteHistory(owner, "n1", { cursor: null, version: null, timezone: "UTC" })).versions
        .items,
    ).toEqual([]);
    await expect(saveNote(owner, "n1", { ...save, markdown: "古い原稿" })).rejects.toMatchObject({
      status: 409,
    });
    // 応答を失った保存の再送（同じ内容・古い版）は、二重に保存せず確定済みとして返す。
    expect(await saveNote(owner, "n1", save)).toMatchObject({ id: "n1", version: 2 });
    expect((await getNote(owner, "n1", "UTC")).note.markdown).toBe("追記");
    expect(
      (
        await saveNote(owner, "n1", {
          ...save,
          expectedVersion: 2,
          markdown: "次の編集",
          editGroup: "g2",
        })
      ).version,
    ).toBe(3);
    const history = await getNoteHistory(owner, "n1", {
      cursor: null,
      version: 2,
      timezone: "UTC",
    });
    expect(history.versions.items.map((row) => row.version)).toEqual([2]);
    expect(history.selected?.markdown).toBe("追記");
    await saveNote(owner, "n1", {
      ...save,
      expectedVersion: 3,
      markdown: "次の編集を継続",
      editGroup: "g2",
    });
    expect(
      (await getNoteHistory(owner, "n1", { cursor: null, version: null, timezone: "UTC" })).versions
        .items,
    ).toHaveLength(1);
    await saveNote(owner, "n1", {
      ...save,
      expectedVersion: 4,
      markdown: "別の編集",
      editGroup: "g3",
    });
    expect(
      (
        await getNoteHistory(owner, "n1", { cursor: null, version: null, timezone: "UTC" })
      ).versions.items.map((row) => row.version),
    ).toEqual([4, 2]);
    await expect(createNote(owner, input)).rejects.toMatchObject({ status: 409 });
    const current = (await getNote(owner, "n1", "UTC")).note;
    expect((await createNote(owner, { ...input, markdown: current.markdown })).version).toBe(5);
    expect(current.createdAt).toBe(1000);
  });
  it("同時に再送された初版も一度だけ作成する", async () => {
    const owner = await setup();
    const input = draft(owner);
    const results = await Promise.all([createNote(owner, input), createNote(owner, input)]);
    expect(results[0]).toEqual(results[1]);
    expect((await listNotes(owner, null, "UTC")).items.map((row) => row.id)).toEqual(["n1"]);
  });

  it("同じ更新日時でもID順で50件ずつ返し、削除済みの関連先のラベルを保つ", async () => {
    const owner = await setup();
    await createVenue(owner, { id: "v1", name: "以前の店" });
    await t.query(
      `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<51)
      INSERT INTO notes(owner_id,id,venue_id,markdown,edit_group,created_at,updated_at)
      SELECT ?,printf('n%03d',i),'v1',?,'g',1000,2000 FROM seq`,
      owner,
      markdown,
    );
    const venuePage = await getVenueDetail(owner, "v1", null);
    const first = await listNotes(owner, null, "UTC");
    expect(first.items).toHaveLength(50);
    expect(first.items[0]).toMatchObject({
      id: "n051",
      targetLabel: "以前の店",
      excerpt: markdown.slice(0, 80),
    });
    await t.query("UPDATE notes SET deleted_at=3000 WHERE owner_id=? AND id='n051'", owner);
    const second = await listNotes(owner, first.nextCursor, "UTC");
    expect(second.items.map((row) => row.id)).toEqual(["n001"]);
    expect(second.nextCursor).toBeNull();
    const venueNext = await getVenueDetail(owner, "v1", venuePage.notes.nextCursor);
    expect(venueNext.notes.items.map((row) => row.id)).toEqual(["n001"]);
    expect(venueNext.notes.nextCursor).toBeNull();
    await t.query("UPDATE venues SET deleted_at=3000 WHERE owner_id=? AND id='v1'", owner);
    expect((await getNote(owner, "n050", "UTC")).note.targetLabel).toBe("以前の店");
    await expect(getVenueDetail(owner, "v1", null)).rejects.toMatchObject({ status: 404 });
  });

  it("履歴の新しい版が増えても続きに同じ版を重複表示しない", async () => {
    const owner = await setup();
    await createNote(owner, draft(owner));
    await t.query("UPDATE notes SET version=100 WHERE owner_id=?", owner);
    await t.query(
      `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<51)
      INSERT INTO note_history(owner_id,note_id,version,markdown,saved_at)
      SELECT ?,'n1',i,printf('本文%d',i),i FROM seq`,
      owner,
    );
    const first = await getNoteHistory(owner, "n1", {
      cursor: null,
      version: null,
      timezone: "UTC",
    });
    expect(first.versions.items.map((row) => row.version)).toEqual(
      Array.from({ length: 50 }, (_, index) => 51 - index),
    );
    await t.query(
      "INSERT INTO note_history(owner_id,note_id,version,markdown,saved_at) VALUES(?,'n1',60,'新しい編集',60)",
      owner,
    );
    const next = await getNoteHistory(owner, "n1", {
      cursor: first.versions.nextCursor,
      version: 1,
      timezone: "UTC",
    });
    expect(next.versions.items.map((row) => row.version)).toEqual([1]);
    expect(next.versions.nextCursor).toBeNull();
    expect(next.selected?.markdown).toBe("本文1");
  });

  it("本人・まとめの一意性を保護し、他人のIDを公開しない", async () => {
    const owner = await setup();
    const other = await t.newOwner();
    const input = draft(owner);
    await expect(createNote(owner, { ...input, expectedUserId: other })).rejects.toMatchObject({
      status: 409,
    });
    await createNote(owner, input);
    await createNote(owner, draft(owner, "sum", "summary"));
    await expect(createNote(owner, draft(owner, "sum2", "summary"))).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      saveNote(
        owner,
        "n1",
        saveNoteSchema.parse({ ...input, expectedVersion: 1, expectedUserId: other }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(getNote(other, "n1", "UTC")).rejects.toMatchObject({ status: 404 });
    await expect(
      getNoteHistory(other, "n1", { cursor: null, version: null, timezone: "UTC" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(getNewNoteContext(other, input.target, "UTC")).rejects.toMatchObject({
      status: 404,
    });
    expect((await listNotes(other, null, "UTC")).items).toEqual([]);
  });
  it("観測の人物と同卓を訂正し、関連のみの訂正で本文履歴を増やさない", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "相手" });
    await createVenue(owner, { id: "v1", name: "店" });
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s1','v1',1000,5000)",
      owner,
    );
    await t.query(
      "INSERT INTO encounters(owner_id,id,session_id,player_id,joined_at) VALUES(?,'e1','s1','p1',2000)",
      owner,
    );
    await t.query(
      "INSERT INTO encounters(owner_id,id,session_id,player_id,joined_at) VALUES(?,'e2','s1','p2',3000)",
      owner,
    );
    const input = draft(owner);
    await createNote(owner, { ...input, target: { ...input.target, encounterId: "e1" } });
    expect((await getNote(owner, "n1", "UTC", "p2")).encounterChoices).toEqual([
      { id: "e2", label: "店 1970/01/01 00:00" },
    ]);
    const changed = saveNoteSchema.parse({
      ...input,
      expectedVersion: 1,
      target: { kind: "observation", targetId: "p2", encounterId: "e2" },
      editGroup: "g2",
    });
    await saveNote(owner, "n1", changed);
    expect((await getNote(owner, "n1", "UTC")).note.target).toEqual(changed.target);
    expect(
      (await getNoteHistory(owner, "n1", { cursor: null, version: null, timezone: "UTC" })).versions
        .items,
    ).toEqual([]);
    await expect(
      saveNote(owner, "n1", {
        ...changed,
        expectedVersion: 2,
        target: { ...changed.target, encounterId: "e1" },
      }),
    ).rejects.toMatchObject({ status: 404 });
    await saveNote(owner, "n1", {
      ...changed,
      expectedVersion: 2,
      target: { kind: "observation", targetId: "p2" },
    });
    expect((await getNote(owner, "n1", "UTC")).note.target.encounterId).toBeNull();
  });
  it("Anonymous の改名と人物用ハイライトが観測の作成日時・関係・店舗の原文に影響しない", async () => {
    const owner = await setup();
    await createPlayer(owner, { id: "p2", name: "同名" });
    await createTag(owner, {
      id: "tag",
      name: "BTN",
      category: null,
      color: "red",
    });
    await setTag(owner, "p1", { tagId: "tag", attached: true });
    await createNote(owner, draft(owner));
    await createNote(owner, draft(owner, "summary", "summary"));
    await createVenue(owner, { id: "v1", name: "店" });
    await createNote(owner, draft(owner, "venue", "venue", "v1"));
    const before = (await getNote(owner, "venue", "UTC")).note;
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
    const summary = draft(owner, "summary", "summary");
    await saveNote(
      owner,
      "summary",
      saveNoteSchema.parse({
        ...summary,
        expectedVersion: 1,
        markdown: "まとめを訂正",
        editGroup: "g2",
      }),
    );
    const observation = (await getNote(owner, "n1", "UTC")).note;
    expect(observation.createdAt).toBe(1000);
    expect(observation.target.targetId).toBe("p1");
    expect(observation.targetLabel).toBe("同名");
    expect((await getNote(owner, "venue", "UTC")).note).toEqual(before);
    expect(
      (await getNoteHistory(owner, "venue", { cursor: null, version: null, timezone: "UTC" }))
        .versions.items,
    ).toEqual([]);
    expect(await t.query("SELECT player_id FROM taggings WHERE owner_id=?", owner)).toEqual([
      { player_id: "p1" },
    ]);
    await t.query("UPDATE players SET deleted_at=6000 WHERE owner_id=? AND id='p1'", owner);
    expect(
      (await listNotes(owner, null, "UTC")).items.find((row) => row.id === "n1")?.targetLabel,
    ).toBe("同名");
    expect((await getVenueDetail(owner, "v1", null)).notes.items[0]?.id).toBe("venue");
    await t.query(
      "INSERT INTO play_sessions(owner_id,id,venue_id,started_at,ended_at) VALUES(?,'s1','v1',0,1000)",
      owner,
    );
    await createNote(
      owner,
      createNoteSchema.parse({
        ...draft(owner, "session"),
        target: { kind: "session", targetId: "s1" },
      }),
    );
    await t.query("UPDATE play_sessions SET deleted_at=2000 WHERE owner_id=? AND id='s1'", owner);
    expect((await getNote(owner, "session", "Asia/Tokyo")).note.targetLabel).toBe(
      "店 1970/01/01 09:00",
    );
  });
});
