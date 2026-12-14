import { describe, expect, it } from "vite-plus/test";
import {
  createTag,
  getHighlights,
  getSettings,
  listTags,
  saveHighlights,
  setTimezone,
  updateTag,
} from "../src/server/settings";
import { saveHighlightsSchema } from "../src/shared/schemas";
import { useTestDb } from "./helpers/db";

const rule = {
  id: "r",
  pattern: "BTN",
  mode: "literal",
  caseSensitive: false,
  enabled: true,
  color: "#ff0000",
  background: null,
  bold: true,
  italic: false,
  underline: false,
} satisfies NonNullable<Parameters<typeof saveHighlights>[1]>["highlights"][number];
describe("設定", () => {
  const t = useTestDb();
  it("タイムゾーンを本人だけに保存する", async () => {
    const owner = await t.newOwner();
    const other = await t.newOwner();
    await setTimezone(owner, { timezone: "UTC" });
    expect((await getSettings(owner, "player")).timezone).toBe("UTC");
    expect((await getSettings(other, "player")).timezone).toBe("Asia/Tokyo");
  });
  it("対象別の初回保存と更新で版を検証し、競合時は原設定を保つ", async () => {
    const owner = await t.newOwner();
    expect(await getHighlights(owner, "player")).toEqual({
      scope: "player",
      version: null,
      highlights: [],
    });
    await saveHighlights(owner, { scope: "player", expectedVersion: null, highlights: [rule] });
    await expect(
      saveHighlights(owner, { scope: "player", expectedVersion: null, highlights: [] }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await getHighlights(owner, "player")).highlights).toEqual([rule]);
    await saveHighlights(owner, {
      scope: "player",
      expectedVersion: 1,
      highlights: [
        { ...rule, color: "#00ff00" },
        { ...rule, id: "r2", pattern: "CO" },
      ],
    });
    await expect(
      saveHighlights(owner, { scope: "player", expectedVersion: 1, highlights: [] }),
    ).rejects.toMatchObject({ status: 409 });
    const settings = await getSettings(owner, "player");
    expect(settings.highlights.version).toBe(2);
    expect(settings.highlights.highlights.map((item) => item.id)).toEqual(["r", "r2"]);
    expect(await getHighlights(owner, "venue")).toEqual({
      scope: "venue",
      version: null,
      highlights: [],
    });
    expect(await getHighlights(await t.newOwner(), "player")).toEqual({
      scope: "player",
      version: null,
      highlights: [],
    });
  });
  it("不正な正規表現や空文字に一致する式は入力スキーマで拒否する", () => {
    for (const pattern of ["[", "a*"]) {
      expect(
        saveHighlightsSchema.safeParse({
          scope: "player",
          expectedVersion: null,
          highlights: [{ ...rule, mode: "regex", pattern }],
        }).success,
      ).toBe(false);
    }
    expect(
      saveHighlightsSchema.safeParse({
        scope: "player",
        expectedVersion: null,
        highlights: [{ ...rule, pattern: "[" }],
      }).success,
    ).toBe(true);
  });
  it("タグはカテゴリ・名前順で、競合・別人・削除済みを保護する", async () => {
    const owner = await t.newOwner();
    const other = await t.newOwner();
    await createTag(owner, { id: "b", name: "B", category: null, color: "blue" });
    await createTag(owner, { id: "a", name: "A", category: null, color: "red" });
    expect((await listTags(owner)).map((tag) => tag.id)).toEqual(["a", "b"]);
    await expect(
      createTag(owner, { id: "a", name: "重複ID", category: null, color: "red" }),
    ).rejects.toMatchObject({ status: 409 });
    await updateTag(owner, {
      tagId: "a",
      expectedVersion: 1,
      name: "更新",
      category: null,
      color: "green",
    });
    await expect(
      updateTag(owner, {
        tagId: "a",
        expectedVersion: 1,
        name: "古い更新",
        category: null,
        color: "green",
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      updateTag(other, {
        tagId: "a",
        expectedVersion: 2,
        name: "他人",
        category: null,
        color: "green",
      }),
    ).rejects.toMatchObject({ status: 404 });
    await t.query("UPDATE tags SET deleted_at=1000 WHERE owner_id=? AND id='a'", owner);
    expect((await listTags(owner)).map((tag) => tag.id)).toEqual(["b"]);
  });
});
