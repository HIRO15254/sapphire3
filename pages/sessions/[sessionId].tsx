import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Text,
} from "@mantine/core";
import { Link, useRouter, useShared } from "@void/react";
import { IconEdit, IconPencil, IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { PageHeader } from "../../src/components/PageHeader";
import { PlayerName } from "../../src/components/PlayerName";
import { RowLink, RowList } from "../../src/components/RowList";
import { Section } from "../../src/components/Section";
import { Sheet } from "../../src/components/Sheet";
import { EncounterForm, SessionCorrection } from "../../src/components/sessions/SessionForms";
import { SessionPeriod } from "../../src/components/sessions/SessionPeriod";
import { playerLabel } from "../../src/shared/player-label";
import { formatDateTime, formatDuration } from "../../src/shared/time";
import type { EncounterRow } from "../../src/shared/types";
import type { Props } from "./[sessionId].server";

function EncounterItem({
  encounter,
  timezone,
  onEdit,
}: {
  encounter: EncounterRow;
  timezone: string;
  onEdit: () => void;
}) {
  return (
    <Group wrap="nowrap" align="flex-start" gap="sm" px="md" py="sm">
      <Stack gap={2} flex={1} miw={0}>
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Anchor
            component={Link}
            href={routeUrl("/players/[playerId]", { params: { playerId: encounter.playerId } })}
            fw={600}
            lineClamp={1}
          >
            <PlayerName name={encounter.playerName} playerId={encounter.playerId} />
          </Anchor>
          <Text size="sm" flex="none">
            {formatDuration(encounter.durationMs)}
          </Text>
        </Group>
        <Text size="xs">
          {formatDateTime(encounter.joinedAt, timezone)} –{" "}
          {encounter.effectiveLeftAt === null
            ? "At table"
            : formatDateTime(encounter.effectiveLeftAt, timezone)}
          {encounter.seat !== null && ` · Seat ${encounter.seat}`}
        </Text>
        {encounter.clue && <Text size="xs">Clue: {encounter.clue}</Text>}
        {encounter.notes.map((note) => (
          <Anchor
            key={note.id}
            component={Link}
            href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
            size="sm"
            lineClamp={2}
          >
            {note.excerpt || "No content"}
          </Anchor>
        ))}
      </Stack>
      <ActionIcon
        variant="default"
        size="lg"
        aria-label={`Correct encounter with ${playerLabel(encounter.playerName, encounter.playerId)}`}
        onClick={onEdit}
      >
        <IconPencil size={16} />
      </ActionIcon>
    </Group>
  );
}

export default function SessionPage(detail: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  // 訂正中の同卓記録。閉じる動きの間も中身を残すため、開閉とは別に持つ。
  const [encounterId, setEncounterId] = useState<string | null>(null);
  const [encounterOpen, setEncounterOpen] = useState(false);
  const { session } = detail;
  const editingEncounter = detail.encounters.find((encounter) => encounter.id === encounterId);
  return (
    <Stack gap="lg">
      <PageHeader title={session.venueName} back={routeUrl("/sessions")}>
        <ActionIcon
          variant="default"
          size="input-md"
          aria-label="Correct session"
          onClick={() => setEditing(true)}
        >
          <IconPencil size={18} />
        </ActionIcon>
      </PageHeader>

      <Paper withBorder p="md">
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="sm">
          <div>
            <SessionPeriod session={session} timezone={timezone} asOf={detail.asOf} />
          </div>
          {session.endedAt === null && (
            <Badge variant="dot" color="green" size="sm" flex="none">
              In progress
            </Badge>
          )}
        </Group>
      </Paper>

      <Section
        title={`Encounters · ${new Set(detail.encounters.map((encounter) => encounter.playerId)).size} players`}
        action={
          <Button
            variant="default"
            size="sm"
            leftSection={<IconPlus size={16} />}
            onClick={() => setAdding(true)}
          >
            Add
          </Button>
        }
      >
        {detail.encounters.length === 0 ? (
          <Text size="sm">
            No encounters yet. If you forgot to log one, use &quot;Add&quot; to record it.
          </Text>
        ) : (
          <RowList>
            {detail.encounters.map((encounter) => (
              <EncounterItem
                key={encounter.id}
                encounter={encounter}
                timezone={timezone}
                onEdit={() => {
                  setEncounterId(encounter.id);
                  setEncounterOpen(true);
                }}
              />
            ))}
          </RowList>
        )}
      </Section>

      <Section
        title="Session note"
        action={
          <Button
            component={Link}
            href={routeUrl("/notes/new", { query: { kind: "session", targetId: session.id } })}
            size="sm"
            leftSection={<IconEdit size={16} />}
          >
            Write a note
          </Button>
        }
      >
        {detail.notes.length === 0 ? (
          <Text size="sm">No notes yet.</Text>
        ) : (
          <RowList>
            {detail.notes.map((note) => (
              <RowLink
                key={note.id}
                href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
                label={note.excerpt || "No content"}
                description={`Updated ${formatDateTime(note.updatedAt, timezone)}`}
              />
            ))}
          </RowList>
        )}
      </Section>

      <Sheet opened={editing} onClose={() => setEditing(false)} title="Correct session">
        <Stack gap="md">
          <SessionCorrection
            detail={detail}
            timezone={timezone}
            onSaved={() => setEditing(false)}
          />
          <Divider />
          <DeleteButton
            kind="session"
            id={session.id}
            version={session.version}
            fullWidth
            onDeleted={async () => {
              await router.visit(routeUrl("/sessions"), { resolveOn: "data" });
            }}
          >
            Delete this session
          </DeleteButton>
        </Stack>
      </Sheet>

      <Sheet opened={adding} onClose={() => setAdding(false)} title="Add encounter">
        <EncounterForm detail={detail} timezone={timezone} onSaved={() => setAdding(false)} />
      </Sheet>

      <Sheet
        opened={encounterOpen && editingEncounter !== undefined}
        onClose={() => setEncounterOpen(false)}
        title="Correct encounter"
      >
        {editingEncounter && (
          <Stack gap="md">
            <EncounterForm
              key={editingEncounter.id}
              detail={detail}
              encounter={editingEncounter}
              timezone={timezone}
              onSaved={() => setEncounterOpen(false)}
            />
            <Divider />
            <DeleteButton
              kind="encounter"
              id={editingEncounter.id}
              version={editingEncounter.version}
              fullWidth
            >
              Delete this encounter
            </DeleteButton>
          </Stack>
        )}
      </Sheet>
    </Stack>
  );
}
