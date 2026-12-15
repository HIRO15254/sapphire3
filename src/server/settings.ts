// サーバー専用。タイムゾーン、人物タグ、対象別ハイライト。
import { z } from "zod";
import { highlightRuleSchema } from "../shared/schemas";
import type {
  createTagSchema,
  saveHighlightsSchema,
  setTimezoneSchema,
  updateTagSchema,
} from "../shared/schemas";
import type { HighlightScope, HighlightSettings, SettingsData, Tag } from "../shared/types";
import { all, first, run, violationOf } from "./d1";
import { conflict, notFound, rejectNoChange } from "./errors";

export async function listTags(ownerId: string): Promise<Array<Tag>> {
  return all<Tag>(
    "SELECT id,name,category,color,version FROM tags WHERE owner_id=?1 AND deleted_at IS NULL ORDER BY category,name,id",
    ownerId,
  );
}
export async function getHighlights(
  ownerId: string,
  scope: HighlightScope,
): Promise<HighlightSettings> {
  const row = await first<{ highlights_json: string; version: number }>(
    "SELECT highlights_json,version FROM editor_settings WHERE owner_id=?1 AND scope=?2",
    ownerId,
    scope,
  );
  return {
    scope,
    version: row?.version ?? null,
    highlights: row ? z.array(highlightRuleSchema).parse(JSON.parse(row.highlights_json)) : [],
  };
}
export async function getSettings(ownerId: string, scope: HighlightScope): Promise<SettingsData> {
  const [profile, tags, highlights] = await Promise.all([
    first<{ timezone: string }>("SELECT timezone FROM profiles WHERE owner_id=?1", ownerId),
    listTags(ownerId),
    getHighlights(ownerId, scope),
  ]);
  if (!profile) {
    return notFound();
  }
  return { timezone: profile.timezone, tags, highlights };
}
export async function setTimezone(
  ownerId: string,
  input: z.infer<typeof setTimezoneSchema>,
): Promise<void> {
  if (
    (await run("UPDATE profiles SET timezone=?2 WHERE owner_id=?1", ownerId, input.timezone)) === 0
  ) {
    notFound();
  }
}
export async function createTag(
  ownerId: string,
  input: z.infer<typeof createTagSchema>,
): Promise<void> {
  try {
    await run(
      "INSERT INTO tags(owner_id,id,name,category,color) VALUES(?1,?2,?3,?4,?5)",
      ownerId,
      input.id,
      input.name,
      input.category,
      input.color,
    );
  } catch (error) {
    if (violationOf(error) === "unique") {
      conflict("A tag with the same ID already exists");
    }
    throw error;
  }
}
export async function updateTag(
  ownerId: string,
  input: z.infer<typeof updateTagSchema>,
): Promise<void> {
  const changes = await run(
    "UPDATE tags SET name=?4,category=?5,color=?6,version=version+1 WHERE owner_id=?1 AND id=?2 AND version=?3 AND deleted_at IS NULL",
    ownerId,
    input.tagId,
    input.expectedVersion,
    input.name,
    input.category,
    input.color,
  );
  if (changes === 0) {
    await rejectNoChange("tags", ownerId, input.tagId);
  }
}
export async function saveHighlights(
  ownerId: string,
  input: z.infer<typeof saveHighlightsSchema>,
): Promise<void> {
  try {
    const changes =
      input.expectedVersion === null
        ? await run(
            "INSERT INTO editor_settings(owner_id,scope,highlights_json) VALUES(?1,?2,?3)",
            ownerId,
            input.scope,
            JSON.stringify(input.highlights),
          )
        : await run(
            "UPDATE editor_settings SET highlights_json=?4,version=version+1 WHERE owner_id=?1 AND scope=?2 AND version=?3",
            ownerId,
            input.scope,
            input.expectedVersion,
            JSON.stringify(input.highlights),
          );
    if (changes === 0) {
      conflict("Highlight settings were updated elsewhere. Check the latest state.");
    }
  } catch (error) {
    if (violationOf(error) === "unique") {
      conflict("Highlight settings are already saved");
    }
    throw error;
  }
}
