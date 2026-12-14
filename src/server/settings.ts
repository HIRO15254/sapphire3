// サーバー専用。タイムゾーン、人物タグの定義、対象別ハイライト。
import type { z } from "zod";
import type {
  createTagSchema,
  saveHighlightsSchema,
  setTimezoneSchema,
  updateTagSchema,
} from "../shared/schemas";
import type { HighlightScope, HighlightSettings, SettingsData, Tag } from "../shared/types";

/** 人物タグの定義（カテゴリ・名前順）。削除済みは含めない。 */
export async function listTags(ownerId: string): Promise<Array<Tag>> {
  throw new Error("未実装");
}

/** 対象種別のハイライト。未保存なら version: null と空の一覧。 */
export async function getHighlights(
  ownerId: string,
  scope: HighlightScope,
): Promise<HighlightSettings> {
  throw new Error("未実装");
}

export async function getSettings(ownerId: string, scope: HighlightScope): Promise<SettingsData> {
  throw new Error("未実装");
}

/** 表示のタイムゾーンを変更する。記録済みの日時は変えない。 */
export async function setTimezone(
  ownerId: string,
  input: z.infer<typeof setTimezoneSchema>,
): Promise<void> {
  throw new Error("未実装");
}

export async function createTag(
  ownerId: string,
  input: z.infer<typeof createTagSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** 付与先を保ったまま定義を変更する。 */
export async function updateTag(
  ownerId: string,
  input: z.infer<typeof updateTagSchema>,
): Promise<void> {
  throw new Error("未実装");
}

/** ルールを順番ごと保存する。初回は expectedVersion: null。版が違えば 409。 */
export async function saveHighlights(
  ownerId: string,
  input: z.infer<typeof saveHighlightsSchema>,
): Promise<void> {
  throw new Error("未実装");
}
