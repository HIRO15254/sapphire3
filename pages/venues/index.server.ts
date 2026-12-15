import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader } from "../../src/server/owner";
import { createVenue, listVenues } from "../../src/server/venues";
import { createVenueSchema } from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { venues: await listVenues(ownerId) };
});

export const head = defineHead(() => ({ title: "Venues" }));

export const actions = {
  create: defineHandler.withValidator({ body: createVenueSchema })(async (c, { body }) => {
    await createVenue(ownerForAction(c), body);
  }),
};
