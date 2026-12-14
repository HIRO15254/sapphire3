import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  return { userId: user.id };
});

export const head = defineHead(() => ({ title: "ホーム" }));
