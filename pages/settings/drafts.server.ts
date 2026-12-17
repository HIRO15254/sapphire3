import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { ownerForLoader } from "../../src/server/owner";

export type Props = InferProps<typeof loader>;

// 端末の下書きはブラウザ側で読む。サーバーは本人だけを返す。
export const loader = defineHandler((c) => ({ ownerId: ownerForLoader(c) }));

export const head = defineHead(() => ({ title: "Drafts on this device" }));
