import { Alert, Select, Stack, TextInput, Textarea, Text, Anchor } from "@mantine/core";
import { action, Link } from "@void/react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { SubmitButton } from "../SubmitButton";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { playerLabel } from "../../shared/player-label";
import { newId } from "../../shared/ids";
import { SEAT_COUNT_MAX } from "../../shared/schemas";
import type { PlayerRef } from "../../shared/schemas";
import { fromLocalInput, toLocalInput, formatDateTime } from "../../shared/time";
import type { EncounterRow, SessionDetail } from "../../shared/types";

const SEATS = Array.from({ length: SEAT_COUNT_MAX }, (_, index) => ({
  value: String(index + 1),
  label: `Seat ${index + 1}`,
}));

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
      return "Enter a venue and a valid date and time.";
    }
    if (
      endedAt === null &&
      original.endedAt !== null &&
      !window.confirm("Remove the end time and set the session back to in progress?")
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
      <Stack gap="md">
        {error && <Alert color="red">{error}</Alert>}
        <Select
          label="Venue"
          placeholder="Select a venue"
          name="venueId"
          required
          data={detail.venues.map((venue) => ({ value: venue.id, label: venue.name }))}
          value={venueId}
          onChange={setVenueId}
        />
        <TextInput
          type="datetime-local"
          label="Start"
          name="start"
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          label="End"
          name="end"
          description="Leave blank to remove the end time and set the session back to in progress."
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        <SubmitButton fullWidth>Save correction</SubmitButton>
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
  const [seat, setSeat] = useState<string | null>(encounter?.seat ? String(encounter.seat) : null);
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
      return "Enter a valid date and time.";
    }
    const params = { sessionId: original.session.id };
    const target = original.encounter;
    if (target) {
      if (!playerId) {
        return "Select a player.";
      }
      if (
        playerId !== target.playerId &&
        !window.confirm(
          "Observations linked to this period will also move to the selected player. Correct this encounter?",
        )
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
            seat: seat === null ? null : Number(seat),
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
        return "Select a player.";
      }
      if (mode === "named" && !name.trim()) {
        return "Enter a name.";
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
            clue: mode === "temporary" ? "" : clue,
            seat: seat === null ? null : Number(seat),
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
  // Anonymous（名前なし）には手掛かりを入力しない。訂正では、すでにある手掛かりをそのまま保つ。
  const anonymous =
    encounter || mode === "existing"
      ? (playerId === encounter?.playerId
          ? encounter.playerName
          : detail.candidates.find((player) => player.id === playerId)?.name) === null
      : mode === "temporary";
  const choices = detail.candidates.map((player) => ({
    value: player.id,
    label: playerLabel(player.name, player.id),
  }));
  if (encounter && !choices.some((choice) => choice.value === encounter.playerId)) {
    choices.unshift({
      value: encounter.playerId,
      label: playerLabel(encounter.playerName, encounter.playerId),
    });
  }
  return (
    <form action={submit}>
      <Stack gap="md">
        {error && <Alert color="red">{error}</Alert>}
        {!encounter && (
          <Select
            label="Player type"
            name="mode"
            value={mode}
            onChange={setMode}
            allowDeselect={false}
            data={[
              { value: "existing", label: "Existing player" },
              { value: "named", label: "New (named)" },
              { value: "temporary", label: "New (Anonymous)" },
            ]}
          />
        )}
        {(encounter || mode === "existing") && (
          <Select
            label="Player"
            placeholder="Select a player"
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
            label="Name"
            placeholder="Name"
            name="name"
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        )}
        <TextInput
          type="datetime-local"
          label="Joined"
          name="start"
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          label="Left"
          name="end"
          description="Leave blank to follow the session end."
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        <Select
          label="Seat"
          placeholder="Not set"
          name="seat"
          clearable
          data={SEATS}
          value={seat}
          onChange={setSeat}
        />
        {!anonymous && (
          <Textarea
            label="Clue"
            placeholder="Black cap"
            autosize
            minRows={1}
            name="clue"
            maxLength={200}
            value={clue}
            onChange={(event) => setClue(event.currentTarget.value)}
          />
        )}
        {encounter && (
          <>
            <Select
              label="Session"
              name="destination"
              value={destinationId}
              onChange={setDestinationId}
              allowDeselect={false}
              data={[
                { value: detail.session.id, label: "This session" },
                ...original.otherSessions.map((session) => ({
                  value: session.id,
                  label: `${session.venueName} ${formatDateTime(session.startedAt, timezone)}`,
                })),
              ]}
            />
            <Text size="sm">
              Changing the player moves only the observations below. The summary and tags stay.
            </Text>
            {encounter.notes.length === 0 && <Text size="sm">No linked observations.</Text>}
            {encounter.notes.map((note) => (
              <Anchor
                key={note.id}
                size="sm"
                component={Link}
                href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
              >
                {note.excerpt || "No content"}
              </Anchor>
            ))}
          </>
        )}
        <SubmitButton fullWidth>{encounter ? "Save correction" : "Add encounter"}</SubmitButton>
      </Stack>
    </form>
  );
}
