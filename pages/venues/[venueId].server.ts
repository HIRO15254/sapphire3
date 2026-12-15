import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader, paramOf } from "../../src/server/owner";
import { getVenueDetail, renameVenue } from "../../src/server/venues";
import { renameVenueSchema } from "../../src/shared/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return getVenueDetail(ownerId, paramOf(c, "venueId"), c.req.query("cursor") ?? null);
});

export const head = defineHead(() => ({ title: "Venue" }));

export const actions = {
  rename: defineHandler.withValidator({ body: renameVenueSchema })(async (c, { body }) => {
    await renameVenue(ownerForAction(c), paramOf(c, "venueId"), body);
  }),
};
