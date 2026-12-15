import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForLoader } from "../../src/server/owner";
import { listSessions } from "../../src/server/sessions";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  return { sessions: await listSessions(ownerId, c.req.query("cursor") ?? null) };
});

export const head = defineHead(() => ({ title: "History" }));
