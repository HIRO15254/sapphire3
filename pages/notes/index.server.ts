import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { listNotes } from "../../src/server/notes";
import { ownerForLoader, timezoneOf } from "../../src/server/owner";

export type Props = InferProps<typeof loader>;

// 端末にしかない原稿は、ブラウザ側で別に提示する。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return {
    ownerId,
    notes: await listNotes(ownerId, c.req.query("cursor") ?? null, timezoneOf(c)),
  };
});

export const head = defineHead(() => ({ title: "Notes" }));
