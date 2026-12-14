import { Alert, Button, Group, NavLink, Stack, Text, TextInput, Title } from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { useActionState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { MoreLink } from "../../src/components/MoreLink";
import { SubmitButton } from "../../src/components/SubmitButton";
import { actionErrorMessage } from "../../src/lib/action-error";
import { formString } from "../../src/lib/form-data";
import { formatDateTime } from "../../src/shared/time";
import type { Props } from "./[venueId].server";

export default function VenuePage(props: Props) {
  return <VenueDetailPage key={props.venue.id} {...props} />;
}

function VenueDetailPage({ venue, notes }: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [state, submit] = useActionState(
    async (previous: { error: string | null; name: string; version: number }, data: FormData) => {
      const name = formString(data, "name");
      const result = await action("/venues/[venueId]?rename", {
        params: { venueId: venue.id },
        data: { expectedVersion: previous.version, name },
      });
      return result.ok
        ? { error: null, name, version: previous.version + 1 }
        : { ...previous, error: actionErrorMessage(result.error), name };
    },
    { error: null, name: venue.name, version: venue.version },
  );

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={2}>{venue.name}</Title>
        <DeleteButton
          kind="venue"
          id={venue.id}
          version={venue.version}
          onDeleted={async () => {
            await router.visit("/venues", { resolveOn: "data" });
          }}
        />
      </Group>
      <form action={submit}>
        <Stack gap="xs">
          {state.error && <Alert color="red">{state.error}</Alert>}
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              name="name"
              label="店舗名"
              defaultValue={state.name}
              required
              maxLength={100}
              flex={1}
            />
            <SubmitButton>変更</SubmitButton>
          </Group>
        </Stack>
      </form>
      <Title order={3}>店舗メモ</Title>
      <Button
        component={Link}
        href={routeUrl("/notes/new", { query: { kind: "venue", targetId: venue.id } })}
      >
        メモを書く
      </Button>
      {notes.items.length === 0 ? (
        <Text c="dimmed">店舗メモはありません。</Text>
      ) : (
        notes.items.map((note) => (
          <NavLink
            key={note.id}
            component={Link}
            href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
            label={note.excerpt || "本文なし"}
            description={`更新 ${formatDateTime(note.updatedAt, timezone)}・作成 ${formatDateTime(note.createdAt, timezone)}`}
          />
        ))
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
    </Stack>
  );
}
