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
import type { Autosave, ServerNote } from "./autosave";
import { SaveIndicator } from "./SaveIndicator";
import type { NoteSaved } from "../../shared/schemas";
import type { EncounterChoice, HighlightRule, NoteTarget } from "../../shared/types";

export type NoteComposerProps = {
  /** ログイン中の本人ID。端末の下書きはこの本人のものだけを扱う。 */
  ownerId: string;
  /** メモID。新規も入力開始前に呼び出し側が newId() で決めて、同じ値を渡し続ける。 */
  noteId: string;
  /** サーバーにある最新版。まだ作成していない新規メモは null。 */
  note: ServerNote | null;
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
   * 保存先がまだ確定していない（Anonymous の入卓が送信中）。true の間は端末にだけ保存し、サーバーへ送らない。
   * "failed" は入卓が拒否された状態。原稿を残し、「保存先を再選択」と表示する。
   */
  targetState?: "ready" | "pending" | "failed";
  onSaved?: (saved: NoteSaved) => void;
  autoFocus?: boolean;
  placeholder?: string;
  /**
   * 卓の人物のシート用。対象名の見出しを出さず、枠なしで親の幅と高さいっぱいに広げる。長い本文はエディターの中でスクロールする。
   * 要確認になったときの原文のコピーや最新版との見比べは、メモの画面に任せる。
   */
  compact?: boolean;
  onFocusChange?: (focused: boolean) => void;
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
        send: async (draft) => {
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
            throw new Error("Could not get the save result");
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
      void instance.flush();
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
    return <Text size="sm">Sign in as the original user to resume this draft.</Text>;
  }
  // 端末の下書きを確かめる間も同じエディターを読み取り専用で出しておき、確認できたらそのまま編集に切り替える。
  const target = view?.target ?? props.target;
  // 卓の画面では入力欄がいつも出ている。まだ何も書いていない新規メモに「端末にのみ保存」とは出さない。
  const untouched =
    props.compact === true &&
    view !== null &&
    view.baseVersion === null &&
    view.generation === 0 &&
    view.markdown === "";
  // compact のエディターは親の端まで広がるので、ほかの表示は自分で左右を空ける。
  const inset = props.compact ? "md" : undefined;
  return (
    <Stack
      gap={props.compact ? "xs" : "sm"}
      h={props.compact ? "100%" : undefined}
      mih={props.compact ? 0 : undefined}
    >
      {!props.compact && (
        <Text size="sm" fw={600} lineClamp={1}>
          {view?.targetLabel ?? props.targetLabel}
        </Text>
      )}
      {warning && (
        <Alert color="red" mx={inset}>
          {warning}
        </Alert>
      )}
      {view?.message && (
        <Alert color={view.status === "review" ? "orange" : "yellow"} mx={inset}>
          {view.message}
        </Alert>
      )}
      {view?.targetState === "failed" && (
        <Alert color="orange" mx={inset}>
          Choose where to save this again. You can pick the player again from the drafts in your
          notes list.
        </Alert>
      )}
      {target.kind === "observation" && (
        <>
          <TextInput
            type="datetime-local"
            label="Observed at"
            disabled={!view}
            value={
              view && view.observedAt !== null ? toLocalInput(view.observedAt, props.timezone) : ""
            }
            onChange={(event) =>
              controller.current?.edit({
                observedAt: fromLocalInput(event.currentTarget.value, props.timezone),
              })
            }
          />
          {props.encounterChoices && (
            <Select
              label="Encounter"
              placeholder="Choose an encounter"
              clearable
              disabled={!view}
              data={props.encounterChoices.map((choice) => ({
                value: choice.id,
                label: choice.label,
              }))}
              value={target.encounterId ?? null}
              onChange={(encounterId) =>
                controller.current?.edit({ target: { ...target, encounterId } })
              }
            />
          )}
        </>
      )}
      <NoteEditor
        value={view?.markdown ?? props.note?.markdown ?? ""}
        highlights={props.highlights}
        readOnly={!view}
        corner={untouched ? null : <SaveIndicator state={view?.status ?? "checking"} />}
        autoFocus={props.autoFocus}
        placeholder={props.placeholder}
        fill={props.compact}
        minHeight={props.compact ? "4.5rem" : undefined}
        onChange={(markdown) => controller.current?.edit({ markdown })}
        onFocusChange={props.onFocusChange}
      />
      {view?.status === "review" &&
        (props.compact ? (
          <Anchor component={Link} size="sm" href={routeUrl("/notes")} mx={inset} mb="xs">
            Autosave stopped. Review it in the drafts in your notes list
          </Anchor>
        ) : (
          <Stack gap="xs">
            <Text size="sm">Autosave stopped. Copy your text, then reopen the latest version.</Text>
            <Button
              variant="default"
              onClick={() => {
                void navigator.clipboard
                  .writeText(view.markdown)
                  .catch(() =>
                    setWarning(
                      "Could not copy. Select the text in the editor and copy it manually.",
                    ),
                  );
              }}
            >
              Copy your text
            </Button>
            {props.note && (
              <>
                <Text size="sm">Server version (when loaded)</Text>
                <NoteEditor value={props.note.markdown} highlights={props.highlights} readOnly />
              </>
            )}
          </Stack>
        ))}
      {view &&
        view.baseVersion !== null &&
        !props.compact &&
        (router.path === "/" || router.path === "/notes/new") && (
          <Anchor
            component={Link}
            size="sm"
            href={routeUrl("/notes/[noteId]", { params: { noteId: props.noteId } })}
          >
            Open saved note
          </Anchor>
        )}
    </Stack>
  );
}
