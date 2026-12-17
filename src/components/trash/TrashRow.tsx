import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { action } from "@void/react";
import { useActionState, useState } from "react";
import { SubmitButton } from "../SubmitButton";
import { ActionButton } from "../ActionButton";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { fromLocalInput, toLocalInput, formatDateTime } from "../../shared/time";
import type { TrashItem, TrashKind } from "../../shared/types";

const kindLabels = {
  venue: "Venue",
  session: "Session",
  player: "Player",
  encounter: "Encounter",
  playerNote: "Player note",
  venueNote: "Venue note",
  sessionNote: "Session note",
  tag: "Tag",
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
      return "Enter a valid date and time.";
    }
    const changed =
      start !== (initialStart === undefined ? "" : toLocalInput(initialStart, timezone)) ||
      end !== (initialEnd === null ? "" : toLocalInput(initialEnd, timezone)) ||
      resume;
    if (
      original.session &&
      parsedEnd === null &&
      !window.confirm("Restore this session as in progress?")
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
          Check the recorded times. If you change nothing, the original end and leave times are
          kept.
        </Text>
        <TextInput
          type="datetime-local"
          name="start"
          label={original.session ? "Start" : "Join"}
          required
          value={start}
          onChange={(event) => setStart(event.currentTarget.value)}
        />
        <TextInput
          type="datetime-local"
          name="end"
          label={original.session ? "End" : "Leave"}
          description={
            original.session
              ? "Leave empty to restore as in progress."
              : "Leave empty to follow the session end. Restoring alone does not resume the encounter."
          }
          disabled={resume}
          value={end}
          onChange={(event) => setEnd(event.currentTarget.value)}
        />
        {original.encounter && (
          <Text size="sm">
            Session:{" "}
            {original.encounter.sessionEndedAt === null
              ? "In progress"
              : `Ended ${formatDateTime(original.encounter.sessionEndedAt, timezone)}`}
          </Text>
        )}
        {original.encounter && original.encounter.sessionEndedAt === null && (
          <Checkbox
            name="resume"
            label="Restore to the table in progress as at table"
            checked={resume}
            onChange={(event) => setResume(event.currentTarget.checked)}
          />
        )}
        <SubmitButton fullWidth>Restore with these times</SubmitButton>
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
        <div>
          <Group gap="xs" wrap="nowrap">
            <Badge variant="default" size="sm" flex="none">
              {kindLabels[item.kind]}
            </Badge>
            <Text fw={600} lineClamp={1}>
              {item.label}
            </Text>
          </Group>
          <Text size="xs" mt={4}>
            Deleted {formatDateTime(item.deletedAt, timezone)}
          </Text>
        </div>
        {blocked && <Text size="sm">Restore the session first.</Text>}
        {error && <Alert color="red">{error}</Alert>}
        {item.session || item.encounter ? (
          <>
            <Button
              variant="default"
              size="sm"
              disabled={blocked}
              onClick={() => setOpened(!opened)}
            >
              {opened ? "Close" : "Review times and restore"}
            </Button>
            {opened && !blocked && <RestoreForm item={item} timezone={timezone} />}
          </>
        ) : (
          <ActionButton
            variant="default"
            size="sm"
            action={async () => {
              const result = await attempt(() =>
                action("/trash?restore", {
                  data: { kind: item.kind, id: item.id, expectedVersion: item.version },
                }),
              );
              setError(result.ok ? null : actionErrorMessage(result.error));
            }}
          >
            Restore
          </ActionButton>
        )}
      </Stack>
    </Paper>
  );
}
