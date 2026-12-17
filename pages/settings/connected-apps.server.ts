import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { z } from "zod";
import { listConnectedApps, revokeApp } from "../../src/server/oauth";
import { ownerForAction, ownerForLoader } from "../../src/server/owner";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => ({
  apps: await listConnectedApps(ownerForLoader(c)),
}));

export const head = defineHead(() => ({ title: "Connected apps" }));

export const actions = {
  revoke: defineHandler.withValidator({ body: z.object({ clientId: z.string().min(1) }) })(
    async (c, { body }) => {
      await revokeApp(ownerForAction(c), body.clientId);
    },
  ),
};
