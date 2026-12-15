import { isVoidActionError } from "@void/react";
import type { Draft, DraftStorage } from "../../lib/drafts";
import type { NoteSaved } from "../../shared/schemas";
import type { NoteTarget } from "../../shared/types";

export type SaveReply =
  | { ok: true; saved: NoteSaved }
  | { ok: false; status: number; message: string };
export type ServerNote = {
  version: number;
  markdown: string;
  observedAt: number | null;
  /** 新規作成のときだけ送る。既存メモの保存には使わない。 */
  createdAt?: number;
};
type Connection = {
  changed: (draft: Draft, warning: string | null) => void;
  saved?: (saved: NoteSaved) => void;
};
type Options = Partial<Connection> & {
  storage: DraftStorage;
  send: (draft: Draft) => Promise<SaveReply>;
};

const controllers = new Map<string, Map<string, Autosave>>();

/** 同じ本人・メモの版、入力世代、送信を画面の寿命から独立させる。 */
export function getAutosave(initial: Draft, options: Options) {
  let own = controllers.get(initial.ownerId);
  if (!own) {
    own = new Map();
    controllers.set(initial.ownerId, own);
  }
  let instance = own.get(initial.noteId);
  if (!instance) {
    instance = new Autosave(initial, options, () => {
      if (own.get(initial.noteId) !== instance) {
        return;
      }
      own.delete(initial.noteId);
      if (own.size === 0) {
        controllers.delete(initial.ownerId);
      }
    });
    own.set(initial.noteId, instance);
  }
  return instance;
}

export async function discardAutosave(ownerId: string, noteId: string, storage: DraftStorage) {
  const instance = controllers.get(ownerId)?.get(noteId);
  if (instance) {
    await instance.discard();
  } else {
    await storage.remove(ownerId, noteId);
  }
}

/** 本人が保存先を確認した場合だけ、要確認を解除する。 */
export async function repairAutosaveTarget(
  draft: Draft,
  target: NoteTarget,
  targetLabel: string,
  storage: DraftStorage,
) {
  const instance = controllers.get(draft.ownerId)?.get(draft.noteId);
  if (instance) {
    await instance.confirmTarget(target, targetLabel);
  } else {
    await storage.put({
      ...draft,
      target,
      targetLabel,
      status: "local",
      targetState: "ready",
      message: undefined,
      generation: draft.generation + 1,
    });
  }
}

/** 端末への操作も送信も直列化し、送信中の追記を別世代として守る。 */
export class Autosave {
  draft: Draft;
  private options: Options;
  private connections = new Set<Connection>();
  private writes = Promise.resolve();
  private sending = false;
  private dirty = false;
  private discarded = false;
  private warning: string | null = null;
  private serverTarget: NoteTarget;
  private initialization: Promise<void> | undefined;
  private restored = false;
  private cancelRetry: (() => void) | undefined;
  private retryDelay = 10_000;
  private release: (() => void) | undefined;

  constructor(initial: Draft, options: Options, release?: () => void) {
    this.draft = initial;
    this.serverTarget = initial.target;
    this.options = options;
    this.release = release;
  }

  initialize(server: ServerNote | null) {
    this.initialization ??= this.restore(server);
    return this.initialization;
  }

  attach(connection: Connection, targetState: Draft["targetState"], editGroup: string) {
    this.connections.add(connection);
    this.draft = { ...this.draft, editGroup };
    this.setTargetState(targetState);
    if (this.restored) {
      this.publish();
    }
    return () => {
      this.connections.delete(connection);
      if (this.connections.size === 0 && this.draft.targetState === "pending") {
        this.setTargetState("ready");
      }
      void this.flush();
      this.releaseIfIdle();
    };
  }

  private releaseIfIdle() {
    if (this.restored && !this.dirty && !this.sending && this.connections.size === 0) {
      this.release?.();
    }
  }

  private publish() {
    if (this.discarded || (this.initialization && !this.restored)) {
      return;
    }
    this.options.changed?.(this.draft, this.warning);
    for (const connection of this.connections) {
      connection.changed(this.draft, this.warning);
    }
  }

  private persist() {
    // pending は開いている入力欄だけの状態。端末から再開するときは保存を試す。
    const snapshot = {
      ...this.draft,
      targetState: this.draft.targetState === "pending" ? "ready" : this.draft.targetState,
    };
    this.writes = this.writes.then(async () => {
      if (this.discarded) {
        return;
      }
      try {
        await this.options.storage.put(snapshot);
        this.warning = null;
      } catch {
        this.warning = "Could not save on this device. Copy your text before closing this screen.";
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
      this.warning =
        "Could not load the draft on this device. Copy your text before closing this screen.";
    }
    if (this.discarded) {
      return;
    }
    if (local?.ownerId === this.draft.ownerId) {
      this.draft = {
        ...local,
        editGroup: this.draft.editGroup,
        targetState: this.draft.targetState,
      };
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
          this.warning = "Could not delete the saved draft from this device.";
        }
      } else if (local.baseVersion !== (server?.version ?? null)) {
        this.draft = {
          ...this.draft,
          status: "review",
          message:
            "The server version differs from the draft's base version. Copy your text, then reopen the latest version.",
        };
        await this.persist();
      } else if (local.status !== "review") {
        this.draft = { ...this.draft, status: "local" };
      }
    }
    this.restored = true;
    this.publish();
    this.releaseIfIdle();
  }

  private resetRetry() {
    this.cancelRetry?.();
    this.cancelRetry = undefined;
    this.retryDelay = 10_000;
  }

  private scheduleRetry() {
    if (!this.canSend() || this.cancelRetry) {
      return;
    }
    const timer = setTimeout(() => {
      this.cancelRetry = undefined;
      void this.flush();
    }, this.retryDelay);
    this.cancelRetry = () => clearTimeout(timer);
    this.retryDelay = Math.min(this.retryDelay * 2, 60_000);
  }

  edit(change: Partial<Pick<Draft, "markdown" | "target" | "observedAt" | "targetLabel">>) {
    this.resetRetry();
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

  async confirmTarget(target: NoteTarget, targetLabel: string) {
    this.draft = { ...this.draft, status: "local", targetState: "ready", message: undefined };
    this.edit({ target, targetLabel });
    await this.writes;
  }

  setTargetState(targetState: Draft["targetState"]) {
    if (this.draft.targetState === targetState) {
      return;
    }
    this.draft = { ...this.draft, targetState };
    if (targetState === "failed") {
      this.resetRetry();
      this.draft = { ...this.draft, status: "review", message: "Choose where to save this again" };
    }
    this.publish();
    if (this.dirty) {
      void this.persist();
    }
  }

  private canSend() {
    return (
      !this.discarded &&
      this.dirty &&
      this.draft.status !== "review" &&
      this.draft.targetState === "ready"
    );
  }

  async flush(): Promise<void> {
    await this.initialization;
    if (this.sending || !this.canSend()) {
      this.releaseIfIdle();
      return;
    }
    this.cancelRetry?.();
    this.cancelRetry = undefined;
    this.sending = true;
    let pendingWrites = this.writes;
    await pendingWrites;
    while (pendingWrites !== this.writes) {
      pendingWrites = this.writes;
      await pendingWrites;
    }
    if (!this.canSend()) {
      this.sending = false;
      this.releaseIfIdle();
      return;
    }
    const sent = this.draft;
    this.draft = { ...this.draft, status: "sending" };
    this.publish();
    let reply: SaveReply;
    try {
      reply = await this.options.send(sent);
    } catch (error) {
      reply = {
        ok: false,
        status: isVoidActionError(error) ? error.status : 0,
        message: isVoidActionError(error)
          ? error.message
          : "Could not connect. You can resume from the draft on this device.",
      };
    }
    if (this.discarded) {
      this.sending = false;
      return;
    }
    if (reply.ok) {
      this.resetRetry();
      this.draft = { ...this.draft, baseVersion: reply.saved.version };
      if (this.draft.generation === sent.generation) {
        this.dirty = false;
        this.draft = { ...this.draft, status: "saved", message: undefined };
        this.writes = this.writes.then(async () => {
          try {
            await this.options.storage.remove(sent.ownerId, sent.noteId);
          } catch {
            this.warning = "Could not delete the saved draft from this device.";
          }
        });
        await this.writes;
      } else {
        this.draft = { ...this.draft, status: "local", message: undefined };
        await this.persist();
      }
      this.options.saved?.(reply.saved);
      for (const connection of this.connections) {
        connection.saved?.(reply.saved);
      }
    } else {
      const review = (reply.status >= 400 && reply.status < 500) || this.draft.status === "review";
      if (review) {
        this.resetRetry();
      }
      this.draft = { ...this.draft, status: review ? "review" : "local", message: reply.message };
      await this.persist();
    }
    this.sending = false;
    this.publish();
    if (reply.ok) {
      await this.flush();
    } else {
      this.scheduleRetry();
    }
    this.releaseIfIdle();
  }

  async discard() {
    this.discarded = true;
    this.resetRetry();
    await this.writes;
    await this.options.storage.remove(this.draft.ownerId, this.draft.noteId);
    this.release?.();
  }
}

function sameTarget(left: NoteTarget, right: NoteTarget) {
  return (
    left.kind === right.kind &&
    left.targetId === right.targetId &&
    (left.encounterId ?? null) === (right.encounterId ?? null)
  );
}
