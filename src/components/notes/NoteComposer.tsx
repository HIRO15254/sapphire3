import { Alert, Anchor, Button, Select, Stack, Text, TextInput } from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { routeUrl } from "void/routes";
import { actionErrorMessage } from "../../lib/action-error";
import { drafts } from "../../lib/drafts";
import type { Draft } from "../../lib/drafts";
import { newId } from "../../shared/ids";
import { fromLocalInput, toLocalInput } from "../../shared/time";
import { NoteEditor } from "../editor/NoteEditor";
import { getAutosave } from "./autosave";
import type { Autosave } from "./autosave";
import { reconcileDraft } from "./reconcile";
import type { NoteSaved } from "../../shared/schemas";
import type { EncounterChoice, HighlightRule, NoteTarget } from "../../shared/types";

export type NoteComposerProps = {
  /** ログイン中の本人ID。端末の下書きはこの本人のものだけを扱う。 */
  ownerId: string;
  /** メモID。新規も入力開始前に呼び出し側が newId() で決めて、同じ値を渡し続ける。 */
  noteId: string;
  /** サーバーにある最新版。まだ作成していない新規メモは null。 */
  note: { version: number; markdown: string; observedAt: number | null; createdAt: number } | null;
  /** 保存先（新規の初期値、または既存メモの現在の対象） */
  target: NoteTarget;
  targetLabel: string;
  /** 観測の同卓を付け替えるときの候補。省略すると付け替えUIを出さない。 */
  encounterChoices?: Array<EncounterChoice>;
  /** 観測を書いているセッション（下書きに確認用として残す） */
  sessionId?: string | null;
  highlights: Array<HighlightRule>;
  /** 表示用のタイムゾーン */
  timezone: string;
  /**
   * 保存先がまだ確定していない（仮登録者の入卓が送信中）。true の間は端末にだけ保存し、サーバーへ送らない。
   * "failed" は入卓が拒否された状態。原稿を残し、「保存先を再選択」と表示する。
   */
  targetState?: "ready" | "pending" | "failed";
  onSaved?: (saved: NoteSaved) => void;
  autoFocus?: boolean;
};

/** 入力は常に端末の原稿を優先し、競合してもサーバー本文で上書きしない。 */
export function NoteComposer(props: NoteComposerProps) {
  const router = useRouter();
  const { user } = useShared();
  const [view, setView] = useState<Draft | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const controller = useRef<Autosave | null>(null);
  const previousTarget = useRef(props.target);
  const saved = useEffectEvent((result: NoteSaved) => props.onSaved?.(result));
  const initialize = useEffectEvent(() => {
    const now = Date.now();
    return getAutosave(
      {
        ownerId: props.ownerId,
        noteId: props.noteId,
        markdown: props.note?.markdown ?? "",
        target: props.target,
        targetLabel: props.targetLabel,
        observedAt: props.note
          ? props.note.observedAt
          : props.target.kind === "observation"
            ? now
            : null,
        createdAt: props.note?.createdAt ?? now,
        baseVersion: props.note?.version ?? null,
        editGroup: newId(),
        generation: 0,
        status: props.note ? "saved" : "local",
        sessionId: props.sessionId,
        targetState: props.targetState ?? "ready",
      },
      {
        storage: drafts,
        send: async (draft, reconcile) => {
          if (reconcile && draft.baseVersion !== null) {
            const href = routeUrl("/notes/[noteId]", { params: { noteId: draft.noteId } });
            router.flush(href);
            const checked = reconcileDraft(draft, await router.prefetch(href));
            if (checked) {
              return checked;
            }
          }
          const common = {
            expectedUserId: draft.ownerId,
            target: draft.target,
            observedAt: draft.observedAt,
            markdown: draft.markdown,
            editGroup: draft.editGroup,
          };
          const reply =
            draft.baseVersion === null
              ? await action("/notes/new?create", {
                  data: {
                    ...common,
                    id: draft.noteId,
                    createdAt: draft.createdAt,
                  },
                })
              : await action("/notes/[noteId]?save", {
                  params: { noteId: draft.noteId },
                  data: { ...common, expectedVersion: draft.baseVersion },
                });
          if (!reply.ok) {
            return {
              ok: false,
              status: reply.error.status,
              message: actionErrorMessage(reply.error),
            };
          }
          if (!reply.result) {
            throw new Error("保存結果を取得できませんでした");
          }
          return { ok: true, saved: reply.result };
        },
      },
    );
  });
  const restore = useEffectEvent(async (instance: Autosave) => {
    await instance.initialize(props.note);
    if (navigator.onLine) {
      void instance.flush();
    }
  });
  const connect = useEffectEvent((instance: Autosave) =>
    instance.attach(
      {
        changed: (draft, message) => {
          setView(draft);
          setWarning(message);
        },
        saved,
      },
      props.targetState ?? "ready",
      newId(),
    ),
  );
  useEffect(() => {
    if (user?.id !== props.ownerId) {
      return;
    }
    const instance = initialize();
    controller.current = instance;
    const detach = connect(instance);
    void restore(instance);
    const online = () => {
      void instance.reconnect();
    };
    window.addEventListener("online", online);
    return () => {
      detach();
      window.removeEventListener("online", online);
      controller.current = null;
    };
  }, [props.ownerId, props.noteId, user?.id]);

  useEffect(() => {
    controller.current?.setTargetState(props.targetState ?? "ready");
    if (props.targetState === "ready") {
      void controller.current?.flush();
    }
  }, [props.targetState]);

  useEffect(() => {
    const before = previousTarget.current;
    previousTarget.current = props.target;
    const instance = controller.current;
    // 再マウント時の古いLoader値では、保持中の保存先を巻き戻さない。
    if (
      instance &&
      (before.kind !== props.target.kind ||
        before.targetId !== props.target.targetId ||
        before.encounterId !== props.target.encounterId)
    ) {
      instance.edit({ target: props.target, targetLabel: props.targetLabel });
    }
  }, [props.target, props.targetLabel]);

  const generation = view?.generation;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (navigator.onLine) {
        void controller.current?.flush();
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [generation]);

  if (user?.id !== props.ownerId) {
    return <Text size="sm">元の本人でログインすると下書きを再開できます。</Text>;
  }
  if (!view) {
    return (
      <Text size="sm" c="dimmed">
        下書きを確認しています…
      </Text>
    );
  }
  const statusLabels = {
    local: "端末にのみ保存",
    sending: "送信中",
    saved: "保存済み",
    review: "要確認",
  };
  return (
    <Stack gap="xs">
      <Text size="sm">{view.targetLabel}</Text>
      <Text size="xs" c="dimmed" role="status">
        {statusLabels[view.status]}
      </Text>
      {warning && <Alert color="red">{warning}</Alert>}
      {view.message && (
        <Alert color={view.status === "review" ? "orange" : "yellow"}>{view.message}</Alert>
      )}
      {view.targetState === "failed" && (
        <Alert color="orange">
          保存先を選び直してください。メモ一覧の下書きから人物を選び直せます。
        </Alert>
      )}
      {view.target.kind === "observation" && (
        <>
          <TextInput
            type="datetime-local"
            label="観測日時"
            value={view.observedAt === null ? "" : toLocalInput(view.observedAt, props.timezone)}
            onChange={(event) =>
              controller.current?.edit({
                observedAt: fromLocalInput(event.currentTarget.value, props.timezone),
              })
            }
          />
          {props.encounterChoices && (
            <Select
              label="同卓記録"
              clearable
              data={props.encounterChoices.map((choice) => ({
                value: choice.id,
                label: choice.label,
              }))}
              value={view.target.encounterId ?? null}
              onChange={(encounterId) =>
                controller.current?.edit({ target: { ...view.target, encounterId } })
              }
            />
          )}
        </>
      )}
      <NoteEditor
        value={view.markdown}
        highlights={props.highlights}
        autoFocus={props.autoFocus}
        onChange={(markdown) => controller.current?.edit({ markdown })}
      />
      {view.status === "review" && (
        <Stack gap="xs">
          <Text size="sm">
            自動保存を停止しました。原文をコピーしてから最新版を開き直してください。
          </Text>
          <Button
            variant="default"
            onClick={() => {
              void navigator.clipboard
                .writeText(view.markdown)
                .catch(() =>
                  setWarning("コピーできません。入力欄の原文を選択してコピーしてください。"),
                );
            }}
          >
            原文をコピー
          </Button>
          {props.note && (
            <>
              <Text size="sm">サーバーの本文（読み込み時）</Text>
              <NoteEditor value={props.note.markdown} highlights={props.highlights} readOnly />
            </>
          )}
        </Stack>
      )}
      {view.baseVersion !== null && (
        <Anchor
          component={Link}
          href={routeUrl("/notes/[noteId]", { params: { noteId: props.noteId } })}
        >
          保存したメモを開く
        </Anchor>
      )}
    </Stack>
  );
}
