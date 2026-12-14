import { describe, expect, it, vi } from "vite-plus/test";
import { Autosave } from "../src/components/notes/autosave";
import type { SaveReply } from "../src/components/notes/autosave";
import { reconcileDraft } from "../src/components/notes/reconcile";
import { drafts } from "../src/lib/drafts";
import type { Draft, DraftStorage } from "../src/lib/drafts";

const idb = vi.hoisted(() => ({ get: vi.fn(), keys: vi.fn() }));
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: idb.get,
  keys: idb.keys,
  set: vi.fn(),
  del: vi.fn(),
}));

function initial(): Draft {
  return {
    ownerId: "本人",
    noteId: "メモ",
    markdown: "",
    target: { kind: "observation", targetId: "人物" },
    targetLabel: "人物",
    observedAt: 100,
    createdAt: 100,
    baseVersion: null,
    editGroup: "編集",
    generation: 0,
    status: "local",
    targetState: "ready",
  };
}
function setup(send: (draft: Draft) => Promise<SaveReply>, draft = initial()) {
  let stored: Draft | undefined;
  const events: Array<string> = [];
  const storage: DraftStorage = {
    async get() {
      return stored;
    },
    async put(value) {
      stored = value;
      events.push("端末保存");
    },
    async remove() {
      stored = undefined;
      events.push("削除");
    },
    async list() {
      return stored ? [stored] : [];
    },
  };
  const autosave = new Autosave(draft, {
    storage,
    send: async (value) => {
      events.push("送信");
      return send(value);
    },
    changed() {},
  });
  return { autosave, storage, events, stored: () => stored };
}
const success = (version: number): SaveReply => ({
  ok: true,
  saved: { id: "メモ", version, updatedAt: 200 },
});

describe("端末の下書きと自動保存", () => {
  it("入力を端末に保存してから送信し、成功した原稿だけを削除する", async () => {
    const t = setup(async () => success(1));
    t.autosave.edit({ markdown: "原文" });
    await t.autosave.flush();
    expect(t.events).toEqual(["端末保存", "送信", "削除"]);
    expect(t.stored()).toBeUndefined();
    expect(t.autosave.draft.status).toBe("saved");
  });

  it("送信中の追記を残し、初版の応答の版で直列に再送する", async () => {
    // このプロジェクトのTypeScriptの標準ライブラリはwithResolversを含まない。
    let finish: ((reply: SaveReply) => void) | undefined;
    let notifyStarted: (() => void) | undefined;
    const first = new Promise<SaveReply>((resolve) => {
      finish = resolve;
    });
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    const seen: Array<Draft> = [];
    const t = setup(async (draft) => {
      seen.push(draft);
      if (seen.length === 1) {
        notifyStarted?.();
        return first;
      }
      expect(t.stored()?.markdown).toBe("追記した原文");
      return success(2);
    });
    t.autosave.edit({ markdown: "最初の原文" });
    const pending = t.autosave.flush();
    await started;
    t.autosave.edit({ markdown: "追記した原文" });
    finish?.(success(1));
    await pending;
    expect(seen.map((draft) => [draft.markdown, draft.baseVersion])).toEqual([
      ["最初の原文", null],
      ["追記した原文", 1],
    ]);
    expect(t.events.filter((event) => event === "削除")).toEqual(["削除"]);
    expect(t.stored()).toBeUndefined();
  });

  it("端末への書き込み待ちに増えた入力も、保存完了してから送信する", async () => {
    let stored: Draft | undefined;
    const sentAfter: Array<string | undefined> = [];
    const storage: DraftStorage = {
      async get() {
        return stored;
      },
      async put(draft) {
        stored = draft;
        if (draft.generation === 1) {
          autosave.edit({ markdown: "書き込み待ち中の追記" });
        }
      },
      async remove() {
        stored = undefined;
      },
      async list() {
        return stored ? [stored] : [];
      },
    };
    const autosave = new Autosave(initial(), {
      storage,
      async send() {
        sentAfter.push(stored?.markdown);
        return success(1);
      },
      changed() {},
    });
    autosave.edit({ markdown: "最初の入力" });
    await autosave.flush();
    expect(sentAfter).toEqual(["書き込み待ち中の追記"]);
    expect(autosave.draft.status).toBe("saved");
  });

  it("通信失敗では原稿が残り、再送できる", async () => {
    let online = false;
    const t = setup(async () => {
      if (!online) {
        throw new Error("通信断");
      }
      return success(1);
    });
    t.autosave.edit({ markdown: "消さない原文" });
    await t.autosave.flush();
    expect(t.stored()?.markdown).toBe("消さない原文");
    expect(t.autosave.draft.status).toBe("local");
    online = true;
    await t.autosave.flush();
    expect(t.stored()).toBeUndefined();
  });

  it("409と404では入力後も自動再送せず要確認にする", async () => {
    for (const status of [409, 404]) {
      const send = vi.fn(async (): Promise<SaveReply> => ({
        ok: false,
        status,
        message: "保存先を確認してください",
      }));
      const t = setup(send);
      t.autosave.edit({ markdown: "原文" });
      await t.autosave.flush();
      t.autosave.edit({ markdown: "原文と追記" });
      await t.autosave.flush();
      expect(t.stored()?.markdown).toBe("原文と追記");
      expect(t.autosave.draft.status).toBe("review");
      expect(send).toHaveBeenCalledTimes(1);
    }
  });

  it("保存先が未確定の間は端末にだけ残し、確定したら送る", async () => {
    const send = vi.fn(async () => success(1));
    const t = setup(send, { ...initial(), targetState: "pending" });
    t.autosave.edit({ markdown: "仮登録中の観測" });
    await t.autosave.flush();
    expect(send).not.toHaveBeenCalled();
    expect(t.stored()?.markdown).toBe("仮登録中の観測");
    t.autosave.setTargetState("ready");
    await t.autosave.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("後続の編集にも直前に返された版を使う", async () => {
    const seen: Array<number | null> = [];
    const t = setup(
      async (draft) => {
        seen.push(draft.baseVersion);
        return success(seen.length + 3);
      },
      { ...initial(), baseVersion: 3 },
    );
    t.autosave.edit({ markdown: "編集1" });
    await t.autosave.flush();
    t.autosave.edit({ markdown: "編集2" });
    await t.autosave.flush();
    expect(seen).toEqual([3, 4]);
  });

  it("基準版が異なる復元原稿は保持して自動送信しない", async () => {
    const send = vi.fn(async () => success(3));
    const t = setup(send);
    await t.storage.put({ ...initial(), markdown: "端末の原文", baseVersion: 1 });
    await t.autosave.restore({
      version: 2,
      markdown: "別端末の原文",
      observedAt: 100,
      createdAt: 100,
    });
    await t.autosave.flush();
    expect(t.autosave.draft.markdown).toBe("端末の原文");
    expect(t.autosave.draft.status).toBe("review");
    expect(send).not.toHaveBeenCalled();
  });

  it("成功応答を失っても一致する最新版を保存済みとして照合できる", () => {
    const draft = { ...initial(), markdown: "保存された原文", baseVersion: 1 };
    expect(
      reconcileDraft(draft, {
        props: {
          ownerId: "本人",
          note: {
            id: "メモ",
            version: 2,
            markdown: draft.markdown,
            observedAt: draft.observedAt,
            target: draft.target,
            updatedAt: 300,
          },
        },
      }),
    ).toEqual({ ok: true, saved: { id: "メモ", version: 2, updatedAt: 300 } });
  });

  it("再接続時に本人や本文が異なれば送信を許可しない", () => {
    const draft = { ...initial(), markdown: "端末の原文", baseVersion: 1 };
    const note = {
      id: "メモ",
      version: 2,
      markdown: "別端末の変更",
      observedAt: 100,
      target: draft.target,
      updatedAt: 300,
    };
    expect(reconcileDraft(draft, { props: { ownerId: "別人", note } })).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(reconcileDraft(draft, { props: { ownerId: "本人", note } })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(
      reconcileDraft(draft, { props: { ownerId: "本人", note: { ...note, version: 1 } } }),
    ).toBeNull();
  });

  it("端末への書き込みに失敗しても画面の原稿を消さない", async () => {
    const draft = initial();
    let warning: string | null = null;
    const storage: DraftStorage = {
      async get() {
        return undefined;
      },
      async put() {
        throw new Error("保存容量不足");
      },
      async remove() {},
      async list() {
        return [];
      },
    };
    const autosave = new Autosave(
      { ...draft, targetState: "pending" },
      {
        storage,
        send: async () => success(1),
        changed(_value, message) {
          warning = message;
        },
      },
    );
    autosave.edit({ markdown: "コピーして守る原文" });
    await Promise.resolve();
    await Promise.resolve();
    expect(autosave.draft.markdown).toBe("コピーして守る原文");
    expect(warning).toContain("端末に保存できません");
  });

  it("一覧では他の本人のキーの本文を読み込まない", async () => {
    idb.keys.mockResolvedValue([
      ["本人", "メモ"],
      ["別人", "秘密"],
    ]);
    idb.get.mockReset();
    idb.get.mockResolvedValue(initial());
    expect(await drafts.list("本人")).toEqual([initial()]);
    expect(idb.get).toHaveBeenCalledTimes(1);
    expect(idb.get).toHaveBeenCalledWith(["本人", "メモ"], "store");
  });
});
