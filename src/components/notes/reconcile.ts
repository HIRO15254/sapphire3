import { z } from "zod";
import type { Draft } from "../../lib/drafts";
import { noteTargetSchema } from "../../shared/schemas";
import type { SaveReply } from "./autosave";

const pageSchema = z.object({
  props: z.object({
    ownerId: z.string(),
    note: z.object({
      id: z.string(),
      version: z.number(),
      updatedAt: z.number(),
      markdown: z.string(),
      observedAt: z.number().nullable(),
      target: noteTargetSchema,
    }),
  }),
});
const errorSchema = z.object({
  props: z.object({ error: z.object({ status: z.number(), message: z.string() }) }),
});

/** 再接続後も、同じ本人・基準版だけを送る。応答を失った保存は本文で照合する。 */
export function reconcileDraft(draft: Draft, page: unknown): SaveReply | null {
  const parsed = pageSchema.safeParse(page);
  if (parsed.success) {
    const { ownerId, note } = parsed.data.props;
    if (ownerId !== draft.ownerId) {
      return {
        ok: false,
        status: 401,
        message: "本人が変わりました。元の本人でログインし直してください。",
      };
    }
    if (
      note.markdown === draft.markdown &&
      note.observedAt === draft.observedAt &&
      note.target.kind === draft.target.kind &&
      note.target.targetId === draft.target.targetId &&
      (note.target.encounterId ?? null) === (draft.target.encounterId ?? null)
    ) {
      return { ok: true, saved: { id: note.id, version: note.version, updatedAt: note.updatedAt } };
    }
    if (note.version === draft.baseVersion) {
      return null;
    }
    return {
      ok: false,
      status: 409,
      message: "サーバーの本文が変更されています。原文をコピーして最新版を開き直してください。",
    };
  }
  const failed = errorSchema.safeParse(page);
  if (failed.success) {
    if (failed.data.props.error.status === 404 && draft.baseVersion === null) {
      return null;
    }
    return { ok: false, ...failed.data.props.error };
  }
  if (page === null || page === undefined) {
    return {
      ok: false,
      status: 404,
      message: "メモの最新版を開けません。削除状態やログイン中の本人を確認してください。",
    };
  }
  throw new Error("本人とサーバーの最新版を確認できませんでした");
}
