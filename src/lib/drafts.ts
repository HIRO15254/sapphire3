import { createStore, del, get, keys, set } from "idb-keyval";
import type { UseStore } from "idb-keyval";
import type { NoteTarget } from "../shared/types";

export type DraftStatus = "local" | "sending" | "saved" | "review";
export type Draft = {
  ownerId: string;
  noteId: string;
  markdown: string;
  target: NoteTarget;
  targetLabel: string;
  observedAt: number | null;
  createdAt: number;
  baseVersion: number | null;
  editGroup: string;
  generation: number;
  status: DraftStatus;
  sessionId?: string | null;
  targetState: "ready" | "pending" | "failed";
  message?: string;
};

export interface DraftStorage {
  get(ownerId: string, noteId: string): Promise<Draft | undefined>;
  put(draft: Draft): Promise<void>;
  remove(ownerId: string, noteId: string): Promise<void>;
  list(ownerId: string): Promise<Array<Draft>>;
}

// ストアはブラウザで初めて操作したときに開く。
let store: UseStore | undefined;
function draftStore() {
  store ??= createStore("sapphire3-drafts", "drafts");
  return store;
}

export const drafts: DraftStorage = {
  async get(ownerId, noteId) {
    const draft = await get<Draft>([ownerId, noteId], draftStore());
    return draft?.ownerId === ownerId ? draft : undefined;
  },
  put: (draft) =>
    set(
      [draft.ownerId, draft.noteId],
      {
        ...draft,
        targetState: draft.targetState === "pending" ? "ready" : draft.targetState,
      },
      draftStore(),
    ),
  remove: (ownerId, noteId) => del([ownerId, noteId], draftStore()),
  async list(ownerId) {
    const allKeys = await keys(draftStore());
    const ownKeys = allKeys.filter(
      (key) => Array.isArray(key) && key.length === 2 && key[0] === ownerId,
    );
    const ownDrafts = await Promise.all(ownKeys.map((key) => get<Draft>(key, draftStore())));
    return ownDrafts.filter((draft): draft is Draft => draft?.ownerId === ownerId);
  },
};
