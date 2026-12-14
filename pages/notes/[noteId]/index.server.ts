import type { InferProps } from "void";
import { defineHandler, defineHead, definePageAction } from "void";
import { getNote, saveNote } from "../../../src/server/notes";
import { ownerForAction, ownerForLoader, paramOf, timezoneOf } from "../../../src/server/owner";
import { saveNoteSchema } from "../../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

// 未実装（担当エージェントが置き換える）
export const loader = defineHandler((c) => {
  ownerForLoader(c);
  return {};
});

export const head = defineHead(() => ({ title: "メモ" }));

export const actions = {
  // 自動保存は画面を再読込しない。結果は action() の reply.result で受け取る。
  save: definePageAction(
    defineHandler.withValidator({ body: saveNoteSchema })(async (c, { body }) =>
      saveNote(ownerForAction(c), paramOf(c, "noteId"), body),
    ),
    { reload: false },
  ),
};
