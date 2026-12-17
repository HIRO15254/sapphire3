import { ActionIcon, Alert, Button, Divider, Stack, Text, TextInput } from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { IconEdit, IconPencil } from "@tabler/icons-react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { MoreLink } from "../../src/components/MoreLink";
import { PageHeader } from "../../src/components/PageHeader";
import { RowLink, RowList } from "../../src/components/RowList";
import { Section } from "../../src/components/Section";
import { Sheet } from "../../src/components/Sheet";
import { SubmitButton } from "../../src/components/SubmitButton";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { newNoteUrl, noteUrl } from "../../src/lib/note-target";
import { formString } from "../../src/lib/form-data";
import { formatDateTime } from "../../src/shared/time";
import type { Props } from "./[venueId].server";

export default function VenuePage(props: Props) {
  return <VenueDetailPage key={props.venue.id} {...props} />;
}

function VenueDetailPage({ venue, notes }: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, data: FormData) => {
      const name = formString(data, "name");
      const result = await attempt(() =>
        action("/venues/[venueId]?rename", {
          params: { venueId: venue.id },
          data: { expectedVersion: venue.version, name },
        }),
      );
      if (!result.ok) {
        return { error: actionErrorMessage(result.error), name };
      }
      setEditing(false);
      return { error: null, name };
    },
    { error: null, name: venue.name },
  );

  return (
    <Stack gap="lg">
      <PageHeader title={venue.name} back={routeUrl("/venues")}>
        <ActionIcon
          variant="default"
          size="input-md"
          aria-label="Edit venue"
          onClick={() => setEditing(true)}
        >
          <IconPencil size={18} />
        </ActionIcon>
      </PageHeader>

      <Section
        title="Venue note"
        action={
          <Button
            component={Link}
            href={newNoteUrl({ kind: "venue", targetId: venue.id })}
            size="sm"
            leftSection={<IconEdit size={16} />}
          >
            Write a note
          </Button>
        }
      >
        {notes.items.length === 0 ? (
          <Text size="sm">No venue notes yet.</Text>
        ) : (
          <RowList>
            {notes.items.map((note) => (
              <RowLink
                key={note.id}
                href={noteUrl(note.target, note.id)}
                label={note.excerpt || "No content"}
                description={`Updated ${formatDateTime(note.updatedAt, timezone)} · Created ${formatDateTime(note.createdAt, timezone)}`}
              />
            ))}
          </RowList>
        )}
        <MoreLink
          href={
            notes.nextCursor
              ? routeUrl("/venues/[venueId]", {
                  params: { venueId: venue.id },
                  query: { cursor: notes.nextCursor },
                })
              : null
          }
        />
      </Section>

      <Sheet opened={editing} onClose={() => setEditing(false)} title="Edit venue">
        <Stack gap="md">
          <form action={submit}>
            <Stack gap="md">
              {state.error && <Alert color="red">{state.error}</Alert>}
              <TextInput
                name="name"
                label="Venue name"
                placeholder="Venue name"
                defaultValue={state.name}
                required
                maxLength={100}
              />
              <SubmitButton fullWidth>Rename</SubmitButton>
            </Stack>
          </form>
          <Divider />
          <DeleteButton
            kind="venue"
            id={venue.id}
            version={venue.version}
            fullWidth
            onDeleted={async () => {
              await router.visit("/venues", { resolveOn: "data" });
            }}
          >
            Delete this venue
          </DeleteButton>
        </Stack>
      </Sheet>
    </Stack>
  );
}
