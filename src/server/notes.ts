// サーバー専用。メモ（docs/specs/notes.md、docs/database.md「メモの保存」）。
import type { z } from "zod";
import type { createNoteSchema, NoteSaved, saveNoteSchema } from "../shared/schemas";
import type {
  EncounterChoice,
  HighlightSettings,
  NoteDetail,
  NoteKind,
  NoteListItem,
  NoteTarget,
  Page,
} from "../shared/types";

/** メモ編集画面が共通で使う、保存先まわりの情報。 */
export type NoteEditorContext = {
  /** 保存先の表示名 */
  targetLabel: string;
  /** 保存先の種別に応じたハイライト（summary / observation は人物用） */
  highlights: HighlightSettings;
  /** 観測のとき、その人物の同卓記録（新しい順、最大50件）。それ以外は空 */
  encounterChoices: Array<EncounterChoice>;
};

/** 更新の新しい順。関連先が削除されていても含める。メモ自体が削除済みなら含めない。 */
export async function listNotes(
  ownerId: string,
  cursor: string | null,
  timezone: string,
): Promise<Page<NoteListItem>> {
  throw new Error("未実装");
}

/** `/notes/new` の Loader。保存先を検証して返す。空メモは作らない。保存先がなければ 404。 */
export async function getNewNoteContext(
  ownerId: string,
  target: NoteTarget,
  timezone: string,
): Promise<NoteEditorContext> {
  throw new Error("未実装");
}

/**
 * `/notes/[noteId]` の Loader。削除済み・他人のメモは 404。
 * playerId を指定すると、その人物の同卓記録を encounterChoices に返す（観測の付け替え用）。
 */
export async function getNote(
  ownerId: string,
  noteId: string,
  timezone: string,
  playerId?: string | null,
): Promise<{ note: NoteDetail } & NoteEditorContext> {
  throw new Error("未実装");
}

/** 過去の版の一覧（新しい順）と、指定した版の原文。閲覧のみ。 */
export async function getNoteHistory(
  ownerId: string,
  noteId: string,
  options: { cursor: string | null; version: number | null; timezone: string },
): Promise<{
  note: { id: string; kind: NoteKind; targetLabel: string; version: number; updatedAt: number };
  versions: Page<{ version: number; savedAt: number }>;
  selected: { version: number; markdown: string; savedAt: number } | null;
  highlights: HighlightSettings;
}> {
  throw new Error("未実装");
}

/**
 * 初版を作る。同じIDで再送されても、内容が同じなら確定済みの結果を返す（通信断後の照合）。
 * まとめの重複、expectedUserId の不一致、内容が違う同一IDは 409。
 */
export async function createNote(
  ownerId: string,
  input: z.infer<typeof createNoteSchema>,
): Promise<NoteSaved> {
  throw new Error("未実装");
}

/** 本文・対象・観測日時を保存する。古い版なら 409（原稿は端末に残る）。 */
export async function saveNote(
  ownerId: string,
  noteId: string,
  input: z.infer<typeof saveNoteSchema>,
): Promise<NoteSaved> {
  throw new Error("未実装");
}
