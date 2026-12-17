import type { InferProps } from "void";
import { defineHandler, defineHead, definePageAction } from "void";
import { getNote, saveNote } from "../../../../src/server/notes";
import { ownerForAction, ownerForLoader, paramOf, timezoneOf } from "../../../../src/server/owner";
import { saveNoteSchema } from "../../../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  const route = { scope: "session", targetId: paramOf(c, "sessionId") } as const;
  return { ownerId, ...(await getNote(ownerId, route, paramOf(c, "noteId"), timezoneOf(c))) };
});

export const head = defineHead(() => ({ title: "Note" }));

export const actions = {
  // 自動保存は画面を再読込しない。結果は action() の reply.result で受け取る。
  save: definePageAction(
    defineHandler.withValidator({ body: saveNoteSchema })(async (c, { body }) =>
      saveNote(
        ownerForAction(c),
        { scope: "session", targetId: paramOf(c, "sessionId") },
        paramOf(c, "noteId"),
        body,
      ),
    ),
    { reload: false },
  ),
};
