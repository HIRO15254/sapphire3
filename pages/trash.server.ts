import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader, timezoneOf } from "../src/server/owner";
import { deleteRecord, listTrash, restoreRecord } from "../src/server/trash";
import { deleteSchema, restoreSchema } from "../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { trash: await listTrash(ownerId, c.req.query("cursor") ?? null, timezoneOf(c)) };
});

export const head = defineHead(() => ({ title: "ごみ箱" }));

// 削除は各画面から `/trash?delete` を呼ぶ。成功すると呼び出し元の画面の loader が再実行される。
export const actions = {
  delete: defineHandler.withValidator({ body: deleteSchema })(async (c, { body }) => {
    await deleteRecord(ownerForAction(c), body);
  }),
  restore: defineHandler.withValidator({ body: restoreSchema })(async (c, { body }) => {
    await restoreRecord(ownerForAction(c), body);
  }),
};
