import { Alert, Button, Checkbox, Paper, Stack, Text, TextInput } from "@mantine/core";
import { action } from "@void/react";
import { useActionState, useState } from "react";
import { SubmitButton } from "../SubmitButton";
import { ActionButton } from "../ActionButton";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { fromLocalInput, toLocalInput, formatDateTime } from "../../shared/time";
import type { TrashItem, TrashKind } from "../../shared/types";

const kindLabels = {
  venue: "店舗",
  session: "セッション",
  player: "人物",
  encounter: "同卓記録",
  note: "メモ",
  tag: "人物タグ",
} satisfies { [Kind in TrashKind]: string };

function RestoreForm({ item, timezone }: { item: TrashItem; timezone: string }) {
  const [original] = useState(item);
  const initialStart = original.session?.startedAt ?? original.encounter?.joinedAt;
  const initialEnd = original.session
    ? original.session.endedAt
    : (original.encounter?.leftAt ?? null);
  const [start, setStart] = useState(
    initialStart === undefined ? "" : toLocalInput(initialStart, timezone),
  );
  const [end, setEnd] = useState(initialEnd === null ? "" : toLocalInput(initialEnd, timezone));
  const [resume, setResume] = useState(false);
  const [error, submit] = useActionState(async (_previous: string | null) => {
    const parsedStart =
      initialStart !== undefined && start === toLocalInput(initialStart, timezone)
        ? initialStart
        : fromLocalInput(start, timezone);
    const parsedEnd =
      end === (initialEnd === null ? "" : toLocalInput(initialEnd, timezone))
        ? (initialEnd ?? null)
        : fromLocalInput(end, timezone);
    if (parsedStart === null || (end && parsedEnd === null)) {
      return "正しい日時を入力してください。";
    }
    const changed =
      start !== (initialStart === undefined ? "" : toLocalInput(initialStart, timezone)) ||
      end !== (initialEnd === null ? "" : toLocalInput(initialEnd, timezone)) ||
      resume;
    if (
      original.session &&
      parsedEnd === null &&
      !window.confirm("セッションを進行中として元に戻しますか？")
    ) {
      return null;
    }
    const result = await attempt(() =>
      action("/trash?restore", {
        data: {
          kind: original.kind,
          id: original.id,
          expectedVersion: original.version,
          correction: changed
            ? {
                start: parsedStart,
                end: resume ? null : parsedEnd,
                resume,
              }
            : undefined,
        },
      }),
    );
    return result.ok ? null : actionErrorMessage(result.error);
  }, null);
  return (
    <form action={submit}>
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        <Text size="sm">
          記録した時刻を確認してください。変更しなければ、元の終了・退卓時刻を維持します。
        </Text>
        <TextInput
          type="datetime-local"
          name="start"
          label={original.session ? "開始" : "入卓"}
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          name="end"
          label={original.session ? "終了" : "個別退卓"}
          description={
            original.session
              ? "空欄にすると進行中に戻します。"
              : "空欄はセッション終了に従います。復元だけでは同卓を再開しません。"
          }
          disabled={resume}
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        {original.encounter && (
          <Text size="sm">
            親セッション：
            {original.encounter.sessionEndedAt === null
              ? "進行中"
              : `${formatDateTime(original.encounter.sessionEndedAt, timezone)} 終了`}
          </Text>
        )}
        {original.encounter && original.encounter.sessionEndedAt === null && (
          <Checkbox
            name="resume"
            label="進行中の卓へ、同卓中として戻す"
            checked={resume}
            onChange={(event) => setResume(event.currentTarget.checked)}
          />
        )}
        <SubmitButton>この内容で元に戻す</SubmitButton>
      </Stack>
    </form>
  );
}

export function TrashRow({ item, timezone }: { item: TrashItem; timezone: string }) {
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = item.encounter?.sessionDeleted === true;
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Text fw={600}>
          {kindLabels[item.kind]}：{item.label}
        </Text>
        <Text size="sm" c="dimmed">
          削除：{formatDateTime(item.deletedAt, timezone)}
        </Text>
        {blocked && <Text c="dimmed">先にセッションを元に戻してください</Text>}
        {error && <Alert color="red">{error}</Alert>}
        {item.session || item.encounter ? (
          <>
            <Button variant="default" disabled={blocked} onClick={() => setOpened(!opened)}>
              {opened ? "確認を閉じる" : "時刻を確認して元に戻す"}
            </Button>
            {opened && !blocked && <RestoreForm item={item} timezone={timezone} />}
          </>
        ) : (
          <ActionButton
            variant="default"
            action={async () => {
              const result = await attempt(() =>
                action("/trash?restore", {
                  data: { kind: item.kind, id: item.id, expectedVersion: item.version },
                }),
              );
              setError(result.ok ? null : actionErrorMessage(result.error));
            }}
          >
            元に戻す
          </ActionButton>
        )}
      </Stack>
    </Paper>
  );
}
