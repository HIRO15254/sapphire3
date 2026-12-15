import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { getNoteHistory } from "../../../src/server/notes";
import { ownerForLoader, paramOf, timezoneOf } from "../../../src/server/owner";

export type Props = InferProps<typeof loader>;

// 過去の版は閲覧のみ。`?version=<版>` で指定した版の原文を返す。
export const loader = defineHandler(async (c) => {
  const ownerId = ownerForLoader(c);
  const version = Number(c.req.query("version"));
  return getNoteHistory(ownerId, paramOf(c, "noteId"), {
    cursor: c.req.query("cursor") ?? null,
    version: Number.isInteger(version) && version > 0 ? version : null,
    timezone: timezoneOf(c),
  });
});

export const head = defineHead(() => ({ title: "Edit history" }));
