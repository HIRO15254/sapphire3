import type { InferProps } from "void";
import { defineHandler, defineHead, definePageAction } from "void";
import { notFound } from "../../src/server/errors";
import { createNote, getNewNoteContext } from "../../src/server/notes";
import { ownerForAction, ownerForLoader, timezoneOf } from "../../src/server/owner";
import { createNoteSchema, noteTargetSchema } from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

// GET では空メモを作らない。保存先（kind, targetId, encounterId?）を検証して返すだけ。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  const parsed = noteTargetSchema.safeParse({
    kind: c.req.query("kind"),
    targetId: c.req.query("targetId"),
    encounterId: c.req.query("encounterId") ?? null,
  });
  if (!parsed.success) {
    return notFound("Specify where to save the note");
  }
  const target = parsed.data;
  return { ownerId, target, ...(await getNewNoteContext(ownerId, target, timezoneOf(c))) };
});

export const head = defineHead(() => ({ title: "Write a note" }));

export const actions = {
  // 自動保存は画面を再読込しない。結果は action() の reply.result で受け取る。
  create: definePageAction(
    defineHandler.withValidator({ body: createNoteSchema })(async (c, { body }) =>
      createNote(ownerForAction(c), body),
    ),
    { reload: false },
  ),
};
