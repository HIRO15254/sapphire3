import { isVoidActionError } from "@void/react";
import type { Draft, DraftStorage } from "../../lib/drafts";
import type { NoteSaved } from "../../shared/schemas";

export type SaveReply =
  | { ok: true; saved: NoteSaved }
  | { ok: false; status: number; message: string };
export type ServerNote = {
  version: number;
  markdown: string;
  observedAt: number | null;
  createdAt: number;
};
type Options = {
  storage: DraftStorage;
  send: (draft: Draft, reconcile: boolean) => Promise<SaveReply>;
  changed: (draft: Draft, warning: string | null) => void;
  saved?: (saved: NoteSaved) => void;
};

/** 端末への操作も送信も直列化し、送信中の追記を別世代として守る。 */
export class Autosave {
  draft: Draft;
  private options: Options;
  private writes = Promise.resolve();
  private sending = false;
  private dirty = false;
  private stopped = false;
  private warning: string | null = null;
  private needsReconcile = false;
  private serverTarget: Draft["target"];

  constructor(initial: Draft, options: Options) {
    this.draft = initial;
    this.serverTarget = initial.target;
    this.options = options;
  }

  private publish() {
    if (!this.stopped) {
      this.options.changed(this.draft, this.warning);
    }
  }

  private persist() {
    const snapshot = this.draft;
    this.writes = this.writes.then(async () => {
      try {
        await this.options.storage.put(snapshot);
        this.warning = null;
      } catch {
        this.warning = "端末に保存できません。画面を閉じずに原文をコピーしてください。";
      }
      this.publish();
    });
    return this.writes;
  }

  async restore(server: ServerNote | null) {
    let local: Draft | undefined;
    try {
      local = await this.options.storage.get(this.draft.ownerId, this.draft.noteId);
    } catch {
      this.warning = "端末の下書きを読み込めません。画面を閉じる前に原文をコピーしてください。";
    }
    if (this.stopped) {
      return;
    }
    if (local?.ownerId === this.draft.ownerId) {
      this.needsReconcile = true;
      this.draft = { ...local, editGroup: this.draft.editGroup };
      this.dirty = true;
      if (
        server &&
        local.markdown === server.markdown &&
        local.observedAt === server.observedAt &&
        sameTarget(local.target, this.serverTarget)
      ) {
        this.draft = { ...this.draft, baseVersion: server.version, status: "saved" };
        this.dirty = false;
        try {
          await this.options.storage.remove(local.ownerId, local.noteId);
        } catch {
          this.warning = "保存済みの下書きを端末から削除できません。";
        }
      } else if (local.baseVersion !== (server?.version ?? null)) {
        this.draft = {
          ...this.draft,
          status: "review",
          message:
            "サーバーの版と下書きの基準版が異なります。原文をコピーして最新版を開き直してください。",
        };
        await this.persist();
      } else if (local.status !== "review") {
        this.draft = { ...this.draft, status: "local" };
      }
    }
    this.publish();
  }

  edit(change: Partial<Pick<Draft, "markdown" | "target" | "observedAt" | "targetLabel">>) {
    this.dirty = true;
    this.draft = {
      ...this.draft,
      ...change,
      generation: this.draft.generation + 1,
      status: this.draft.status === "review" ? "review" : "local",
    };
    this.publish();
    void this.persist();
  }

  setTargetState(targetState: Draft["targetState"]) {
    if (this.draft.targetState === targetState) {
      return;
    }
    this.draft = { ...this.draft, targetState };
    if (targetState === "failed") {
      this.draft = { ...this.draft, status: "review", message: "保存先を選び直してください" };
    }
    this.publish();
    if (this.dirty) {
      void this.persist();
    }
  }

  private canSend() {
    return (
      !this.stopped &&
      this.dirty &&
      this.draft.status !== "review" &&
      this.draft.targetState === "ready"
    );
  }

  async flush(): Promise<void> {
    if (this.sending || !this.canSend()) {
      return;
    }
    this.sending = true;
    // 待っている間に入力が増えた場合は、その端末書き込みも完了させてから送る。
    let pendingWrites = this.writes;
    await pendingWrites;
    while (pendingWrites !== this.writes) {
      pendingWrites = this.writes;
      await pendingWrites;
    }
    if (!this.canSend()) {
      this.sending = false;
      return;
    }
    const sent = this.draft;
    this.draft = { ...this.draft, status: "sending" };
    this.publish();
    let reply: SaveReply;
    try {
      reply = await this.options.send(sent, this.needsReconcile);
    } catch (error) {
      reply = {
        ok: false,
        status: isVoidActionError(error) ? error.status : 0,
        message: isVoidActionError(error)
          ? error.message
          : "通信できません。端末の下書きから再開できます。",
      };
    }
    if (reply.ok) {
      this.needsReconcile = false;
      this.draft = { ...this.draft, baseVersion: reply.saved.version };
      if (this.draft.generation === sent.generation) {
        this.dirty = false;
        this.draft = { ...this.draft, status: "saved", message: undefined };
        this.writes = this.writes.then(async () => {
          try {
            await this.options.storage.remove(sent.ownerId, sent.noteId);
          } catch {
            this.warning = "保存済みの下書きを端末から削除できません。";
          }
        });
        await this.writes;
      } else {
        this.draft = { ...this.draft, status: "local", message: undefined };
        await this.persist();
      }
      if (!this.stopped) {
        this.options.saved?.(reply.saved);
      }
    } else {
      this.needsReconcile = true;
      this.draft = {
        ...this.draft,
        status: reply.status >= 400 && reply.status < 500 ? "review" : "local",
        message: reply.message,
      };
      await this.persist();
    }
    this.sending = false;
    this.publish();
    if (reply.ok && !this.stopped) {
      await this.flush();
    }
  }

  async reconnect() {
    this.needsReconcile = true;
    await this.flush();
  }

  stop() {
    this.stopped = true;
  }
}

function sameTarget(left: Draft["target"], right: Draft["target"]) {
  return (
    left.kind === right.kind &&
    left.targetId === right.targetId &&
    (left.encounterId ?? null) === (right.encounterId ?? null)
  );
}
