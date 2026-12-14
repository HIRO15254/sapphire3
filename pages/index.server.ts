import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader } from "../src/server/owner";
import { setTag } from "../src/server/players";
import {
  finishSession,
  getHome,
  joinTable,
  leaveTable,
  startSession,
} from "../src/server/sessions";
import { createVenue } from "../src/server/venues";
import {
  createVenueSchema,
  finishSchema,
  joinSchema,
  leaveSchema,
  setTableTagSchema,
  startSchema,
} from "../src/shared/schemas";

export type Props = InferProps<typeof loader>;

// 起動時は `/` だけで現在の卓・各人の累計時間・人物タグ・まとめを確認できる。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { ownerId, ...(await getHome(ownerId)) };
});

export const head = defineHead(() => ({ title: "ホーム" }));

// 別の画面の action を呼ぶとその画面へ移動するので、ホームで使う操作はここに置く。
export const actions = {
  createVenue: defineHandler.withValidator({ body: createVenueSchema })(async (c, { body }) => {
    await createVenue(ownerForAction(c), body);
  }),
  setTag: defineHandler.withValidator({ body: setTableTagSchema })(async (c, { body }) => {
    await setTag(ownerForAction(c), body.playerId, body);
  }),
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
