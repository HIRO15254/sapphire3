import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader } from "../../src/server/owner";
import { createPlayer, listPlayers } from "../../src/server/players";
import { listTags } from "../../src/server/settings";
import { createPlayerSchema } from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  const [players, tags] = await Promise.all([
    listPlayers(ownerId, { cursor: c.req.query("cursor") ?? null }),
    listTags(ownerId),
  ]);
  return { players, tags };
});

export const head = defineHead(() => ({ title: "Players" }));

export const actions = {
  create: defineHandler.withValidator({ body: createPlayerSchema })(async (c, { body }) => {
    await createPlayer(ownerForAction(c), body);
  }),
};
