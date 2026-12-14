import type { InferProps } from "void";
import { defineHandler } from "void";
import { ownerForLoader } from "../../../src/server/owner";

export type Props = InferProps<typeof loader>;

// 未実装（担当エージェントが置き換える）
export const loader = defineHandler((c) => {
  ownerForLoader(c);
  return {};
});
