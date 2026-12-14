import { Alert, Select, Stack, TextInput, Textarea, Text, Anchor } from "@mantine/core";
import { action, Link } from "@void/react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { SubmitButton } from "../SubmitButton";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { playerLabel } from "../../lib/labels";
import { newId } from "../../shared/ids";
import type { PlayerRef } from "../../shared/schemas";
import { fromLocalInput, toLocalInput, formatDateTime } from "../../shared/time";
import type { EncounterRow, SessionDetail } from "../../shared/types";

export function SessionCorrection({
  detail,
  timezone,
  onSaved,
}: {
  detail: SessionDetail;
  timezone: string;
  onSaved: () => void;
}) {
  const [original] = useState(detail.session);
  const [venueId, setVenueId] = useState<string | null>(original.venueId);
  const [start, setStart] = useState(toLocalInput(original.startedAt, timezone));
  const [end, setEnd] = useState(
    original.endedAt === null ? "" : toLocalInput(original.endedAt, timezone),
  );
  const [error, submit] = useActionState(async (_previous: string | null) => {
    const startedAt =
      start === toLocalInput(original.startedAt, timezone)
        ? original.startedAt
        : fromLocalInput(start, timezone);
    const endedAt =
      end === (original.endedAt === null ? "" : toLocalInput(original.endedAt, timezone))
        ? original.endedAt
        : fromLocalInput(end, timezone);
    if (startedAt === null || !venueId || (end && endedAt === null)) {
      return "店舗と正しい日時を入力してください。";
    }
    if (
      endedAt === null &&
      original.endedAt !== null &&
      !window.confirm("終了を取り消し、進行中に戻しますか？")
    ) {
      return null;
    }
    const result = await attempt(() =>
      action("/sessions/[sessionId]?correct", {
        params: { sessionId: original.id },
        data: { expectedVersion: original.version, venueId, startedAt, endedAt },
      }),
    );
    if (!result.ok) {
      return actionErrorMessage(result.error);
    }
    onSaved();
    return null;
  }, null);
  return (
    <form action={submit}>
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        <Select
          label="店舗"
          name="venueId"
          required
          data={detail.venues.map((venue) => ({ value: venue.id, label: venue.name }))}
          value={venueId}
          onChange={setVenueId}
        />
        <TextInput
          type="datetime-local"
          label="開始"
          name="start"
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          label="終了"
          name="end"
          description="空欄にすると終了を取り消し、進行中に戻します。"
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        <SubmitButton>訂正を保存</SubmitButton>
      </Stack>
    </form>
  );
}

export function EncounterForm({
  detail,
  encounter,
  timezone,
  onSaved,
}: {
  detail: SessionDetail;
  encounter?: EncounterRow;
  timezone: string;
  onSaved: () => void;
}) {
  const [original] = useState({
    session: detail.session,
    encounter,
    otherSessions: detail.otherSessions,
  });
  const [ids] = useState(() => ({ encounterId: newId(), playerId: newId() }));
  const [playerId, setPlayerId] = useState<string | null>(encounter?.playerId ?? null);
  const [mode, setMode] = useState<string | null>("existing");
  const [name, setName] = useState("");
  const [start, setStart] = useState(
    toLocalInput(encounter?.joinedAt ?? detail.session.startedAt, timezone),
  );
  const [end, setEnd] = useState(
    !encounter || encounter.leftAt === null ? "" : toLocalInput(encounter.leftAt, timezone),
  );
  const [clue, setClue] = useState(encounter?.clue ?? "");
  const [destinationId, setDestinationId] = useState<string | null>(detail.session.id);
  const [error, submit] = useActionState(async (_previous: string | null) => {
    const initialStart = original.encounter?.joinedAt ?? original.session.startedAt;
    const initialEnd = original.encounter?.leftAt ?? null;
    const joinedAt =
      start === toLocalInput(initialStart, timezone)
        ? initialStart
        : fromLocalInput(start, timezone);
    const leftAt =
      end === (initialEnd === null ? "" : toLocalInput(initialEnd, timezone))
        ? initialEnd
        : fromLocalInput(end, timezone);
    if (joinedAt === null || (end && leftAt === null)) {
      return "正しい日時を入力してください。";
    }
    const params = { sessionId: original.session.id };
    const target = original.encounter;
    if (target) {
      if (!playerId) {
        return "人物を選んでください。";
      }
      if (
        playerId !== target.playerId &&
        !window.confirm("表示中の、この区間に紐づく観測も選択した人物へ移します。訂正しますか？")
      ) {
        return null;
      }
      const destination = original.otherSessions.find((session) => session.id === destinationId);
      const result = await attempt(() =>
        action("/sessions/[sessionId]?correctEncounter", {
          params,
          data: {
            encounterId: target.id,
            expectedVersion: target.version,
            sessionVersion: original.session.version,
            playerId,
            joinedAt,
            leftAt,
            clue,
            destination: destination
              ? { sessionId: destination.id, version: destination.version }
              : undefined,
          },
        }),
      );
      if (!result.ok) {
        return actionErrorMessage(result.error);
      }
    } else {
      if (mode === "existing" && !playerId) {
        return "相手を選んでください。";
      }
      if (mode === "named" && !name.trim()) {
        return "名前を入力してください。";
      }
      const player: PlayerRef =
        mode === "existing" && playerId
          ? { kind: "existing", id: playerId }
          : { kind: "new", id: ids.playerId, name: mode === "named" ? name.trim() : null };
      const result = await attempt(() =>
        action("/sessions/[sessionId]?addEncounter", {
          params,
          data: {
            sessionVersion: original.session.version,
            encounterId: ids.encounterId,
            player,
            joinedAt,
            leftAt,
            clue,
          },
        }),
      );
      if (!result.ok) {
        return actionErrorMessage(result.error);
      }
    }
    onSaved();
    return null;
  }, null);
  const choices = detail.candidates.map((player) => ({
    value: player.id,
    label: playerLabel(player.name, player.last?.clue),
  }));
  if (encounter && !choices.some((choice) => choice.value === encounter.playerId)) {
    choices.unshift({
      value: encounter.playerId,
      label: playerLabel(encounter.playerName, encounter.clue),
    });
  }
  return (
    <form action={submit}>
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        {!encounter && (
          <Select
            label="相手の登録方法"
            name="mode"
            value={mode}
            onChange={setMode}
            allowDeselect={false}
            data={[
              { value: "existing", label: "登録済みの人物" },
              { value: "named", label: "新規（名前あり）" },
              { value: "temporary", label: "新規（仮登録）" },
            ]}
          />
        )}
        {(encounter || mode === "existing") && (
          <Select
            label="人物"
            name="playerId"
            searchable
            required
            data={choices}
            value={playerId}
            onChange={setPlayerId}
          />
        )}
        {!encounter && mode === "named" && (
          <TextInput
            label="名前"
            name="name"
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        )}
        <TextInput
          type="datetime-local"
          label="入卓"
          name="start"
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          label="個別退卓"
          name="end"
          description="空欄ならセッション終了に従います。"
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        <Textarea
          label="手掛かり"
          name="clue"
          maxLength={200}
          value={clue}
          onChange={(event) => setClue(event.currentTarget.value)}
        />
        {encounter && (
          <>
            <Select
              label="所属セッション"
              name="destination"
              value={destinationId}
              onChange={setDestinationId}
              allowDeselect={false}
              data={[
                { value: detail.session.id, label: "このセッション" },
                ...original.otherSessions.map((session) => ({
                  value: session.id,
                  label: `${session.venueName} ${formatDateTime(session.startedAt, timezone)}`,
                })),
              ]}
            />
            <Text size="sm">
              人物を変更すると、次の観測だけが移ります。まとめ・タグは移りません。
            </Text>
            {encounter.notes.length === 0 && (
              <Text size="sm" c="dimmed">
                紐づく観測はありません。
              </Text>
            )}
            {encounter.notes.map((note) => (
              <Anchor
                key={note.id}
                component={Link}
                href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
              >
                {note.excerpt || "本文なし"}
              </Anchor>
            ))}
          </>
        )}
        <SubmitButton>{encounter ? "訂正を保存" : "同卓記録を追加"}</SubmitButton>
      </Stack>
    </form>
  );
}
