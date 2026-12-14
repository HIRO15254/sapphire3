import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader } from "../src/server/owner";
import {
  finishSession,
  getHome,
  joinTable,
  leaveTable,
  startSession,
} from "../src/server/sessions";
import { finishSchema, joinSchema, leaveSchema, startSchema } from "../src/shared/schemas";

export type Props = InferProps<typeof loader>;

// 起動時は `/` だけで現在の卓・各人の累計時間・人物タグ・まとめを確認できる。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { ownerId, ...(await getHome(ownerId)) };
});

export const head = defineHead(() => ({ title: "ホーム" }));

export const actions = {
  start: defineHandler.withValidator({ body: startSchema })(async (c, { body }) => {
    await startSession(ownerForAction(c), body);
  }),
  join: defineHandler.withValidator({ body: joinSchema })(async (c, { body }) => {
    await joinTable(ownerForAction(c), body);
  }),
  leave: defineHandler.withValidator({ body: leaveSchema })(async (c, { body }) => {
    await leaveTable(ownerForAction(c), body);
  }),
  finish: defineHandler.withValidator({ body: finishSchema })(async (c, { body }) => {
    await finishSession(ownerForAction(c), body);
  }),
};
