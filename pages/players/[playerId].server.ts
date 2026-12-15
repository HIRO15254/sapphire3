import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader, paramOf, timezoneOf } from "../../src/server/owner";
import {
  createTagForPlayer,
  getPlayerDetail,
  renamePlayer,
  setTag,
} from "../../src/server/players";
import { createTagSchema, renamePlayerSchema, setTagSchema } from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return getPlayerDetail(ownerId, paramOf(c, "playerId"), {
    tab: c.req.query("tab") === "encounters" ? "encounters" : "observations",
    cursor: c.req.query("cursor") ?? null,
    timezone: timezoneOf(c),
  });
});

export const head = defineHead(() => ({ title: "Player" }));

export const actions = {
  rename: defineHandler.withValidator({ body: renamePlayerSchema })(async (c, { body }) => {
    await renamePlayer(ownerForAction(c), paramOf(c, "playerId"), body);
  }),
  setTag: defineHandler.withValidator({ body: setTagSchema })(async (c, { body }) => {
    await setTag(ownerForAction(c), paramOf(c, "playerId"), body);
  }),
  createTag: defineHandler.withValidator({ body: createTagSchema })(async (c, { body }) => {
    await createTagForPlayer(ownerForAction(c), { ...body, playerId: paramOf(c, "playerId") });
  }),
};
