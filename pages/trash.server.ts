import type { InferProps } from "void";
import { defineHandler, defineHead, definePageAction } from "void";
import { ownerForAction, ownerForLoader, timezoneOf } from "../src/server/owner";
import { deleteRecord, listTrash, restoreRecord } from "../src/server/trash";
import { deleteSchema, restoreSchema } from "../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { trash: await listTrash(ownerId, c.req.query("cursor") ?? null, timezoneOf(c)) };
});

export const head = defineHead(() => ({ title: "Trash" }));

export const actions = {
  // 削除は各画面から呼ぶ。通常の action は成功するとこの画面（/trash）へ移動してしまうので、
  // 再読込なしにして、呼び出し側（DeleteButton）がいまの画面を更新する。
  delete: definePageAction(
    defineHandler.withValidator({ body: deleteSchema })(async (c, { body }) => {
      await deleteRecord(ownerForAction(c), body);
    }),
    { reload: false },
  ),
  restore: defineHandler.withValidator({ body: restoreSchema })(async (c, { body }) => {
    await restoreRecord(ownerForAction(c), body);
  }),
};
