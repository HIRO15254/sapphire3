import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForAction, ownerForLoader } from "../src/server/owner";
import {
  createTag,
  getSettings,
  saveHighlights,
  setTimezone,
  updateTag,
} from "../src/server/settings";
import {
  createTagSchema,
  saveHighlightsSchema,
  setTimezoneSchema,
  updateTagSchema,
} from "../src/shared/schemas";
import type { HighlightScope } from "../src/shared/types";

export type Props = InferProps<typeof loader>;

function scopeOf(value: string | undefined): HighlightScope {
  return value === "venue" || value === "session" ? value : "player";
}

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return getSettings(ownerId, scopeOf(c.req.query("scope")));
});

export const head = defineHead(() => ({ title: "Settings" }));

export const actions = {
  setTimezone: defineHandler.withValidator({ body: setTimezoneSchema })(async (c, { body }) => {
    await setTimezone(ownerForAction(c), body);
    // middleware は action の後に再実行されないので、共有データもここで更新する。
    c.set("shared", { ...c.get("shared"), timezone: body.timezone });
  }),
  createTag: defineHandler.withValidator({ body: createTagSchema })(async (c, { body }) => {
    await createTag(ownerForAction(c), body);
  }),
  updateTag: defineHandler.withValidator({ body: updateTagSchema })(async (c, { body }) => {
    await updateTag(ownerForAction(c), body);
  }),
  saveHighlights: defineHandler.withValidator({ body: saveHighlightsSchema })(
    async (c, { body }) => {
      await saveHighlights(ownerForAction(c), body);
    },
  ),
};
