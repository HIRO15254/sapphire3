import type { InferProps } from "void";
import { defineHandler, defineHead, definePageAction } from "void";
import { createNote, getNewNoteContext } from "../../../../src/server/notes";
import { ownerForAction, ownerForLoader, paramOf, timezoneOf } from "../../../../src/server/owner";
import { createNoteSchema } from "../../../../src/shared/schemas";
import type { NoteTarget } from "../../../../src/shared/types";

export type Props = InferProps<typeof loader>;

// GET では空メモを作らない。保存先を検証して返すだけ。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  const target: NoteTarget = { kind: "venue", targetId: paramOf(c, "venueId") };
  return { ownerId, target, ...(await getNewNoteContext(ownerId, target, timezoneOf(c))) };
});

export const head = defineHead(() => ({ title: "Write a note" }));

export const actions = {
  // 自動保存は画面を再読込しない。結果は action() の reply.result で受け取る。
  create: definePageAction(
    defineHandler.withValidator({ body: createNoteSchema })(async (c, { body }) =>
      createNote(ownerForAction(c), { scope: "venue", targetId: paramOf(c, "venueId") }, body),
    ),
    { reload: false },
  ),
};
