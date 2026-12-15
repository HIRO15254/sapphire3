import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader, paramOf, timezoneOf } from "../../src/server/owner";
import {
  addEncounter,
  correctEncounter,
  correctSession,
  getSessionDetail,
} from "../../src/server/sessions";
import {
  addEncounterSchema,
  correctEncounterSchema,
  correctSessionSchema,
} from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return getSessionDetail(ownerId, paramOf(c, "sessionId"), timezoneOf(c));
});

export const head = defineHead(() => ({ title: "Session" }));

export const actions = {
  addEncounter: defineHandler.withValidator({ body: addEncounterSchema })(async (c, { body }) => {
    await addEncounter(ownerForAction(c), paramOf(c, "sessionId"), body);
  }),
  correct: defineHandler.withValidator({ body: correctSessionSchema })(async (c, { body }) => {
    await correctSession(ownerForAction(c), paramOf(c, "sessionId"), body);
  }),
  correctEncounter: defineHandler.withValidator({ body: correctEncounterSchema })(
    async (c, { body }) => {
      await correctEncounter(ownerForAction(c), paramOf(c, "sessionId"), body);
    },
  ),
};
