import {
  Alert,
  Anchor,
  Badge,
  Button,
  EmptyState,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { Link, useShared } from "@void/react";
import { IconNotebook } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { PageHeader } from "../../src/components/PageHeader";
import { RowLink, RowList } from "../../src/components/RowList";
import { Section } from "../../src/components/Section";
import { NoteComposer } from "../../src/components/notes/NoteComposer";
import { discardAutosave } from "../../src/components/notes/autosave";
import { drafts } from "../../src/lib/drafts";
import type { Draft } from "../../src/lib/drafts";
import { noteKindLabels } from "../../src/lib/labels";
import { formatDateTime } from "../../src/shared/time";
import type { Props } from "./index.server";

export default function NotesPage({ ownerId, notes }: Props) {
  const { timezone } = useShared();
  const [local, setLocal] = useState<Array<Draft>>([]);
  const [opened, setOpened] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void drafts
      .list(ownerId)
      .then((items) => {
        if (active) {
          setLocal(items);
        }
      })
      .catch(() => {
        if (active) {
          setError("Couldn't load the drafts on this device.");
        }
      });
    return () => {
      active = false;
    };
  }, [ownerId]);
  const own = local.filter((draft) => draft.ownerId === ownerId);
  return (
    <Stack gap="lg">
      <PageHeader title="Notes" back={routeUrl("/settings")} />
      {error && <Alert color="red">{error}</Alert>}
      {own.length > 0 && (
        <Section title="Drafts on this device">
          {own.map((draft) => {
            const review = draft.status === "review" || draft.targetState === "failed";
            return (
              <Paper key={draft.noteId} withBorder p="md">
                <Stack gap="sm">
                  <Group justify="space-between" wrap="nowrap" gap="sm">
                    <Text fw={600} lineClamp={1}>
                      {draft.targetLabel}
                    </Text>
                    <Badge variant="dot" color={review ? "red" : "yellow"} size="sm" flex="none">
                      {review ? "Needs review" : "Saved on this device only"}
                    </Badge>
                  </Group>
                  <Text size="sm" lineClamp={2}>
                    {draft.markdown || "No content"}
                  </Text>
                  {draft.message && <Alert color="yellow">{draft.message}</Alert>}
                  <Group gap="sm">
                    <Button variant="default" size="sm" onClick={() => setOpened(draft.noteId)}>
                      Continue writing
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      c="red"
                      onClick={() => {
                        void (async () => {
                          if (
                            !window.confirm(
                              "Discard this draft from this device? Text that hasn't been sent will be lost.",
                            )
                          ) {
                            return;
                          }
                          try {
                            await discardAutosave(ownerId, draft.noteId, drafts);
                            setLocal((items) =>
                              items.filter((item) => item.noteId !== draft.noteId),
                            );
                          } catch {
                            setError("Couldn't discard the draft.");
                          }
                        })();
                      }}
                    >
                      Discard
                    </Button>
                  </Group>
                  {opened === draft.noteId &&
                    (draft.baseVersion !== null ? (
                      <Anchor
                        component={Link}
                        href={routeUrl("/notes/[noteId]", { params: { noteId: draft.noteId } })}
                      >
                        Open the latest server version and draft
                      </Anchor>
                    ) : (
                      <NoteComposer
                        ownerId={ownerId}
                        noteId={draft.noteId}
                        note={null}
                        target={draft.target}
                        targetLabel={draft.targetLabel}
                        targetState="ready"
                        sessionId={draft.sessionId}
                        timezone={timezone}
                        highlights={[]}
                      />
                    ))}
                  {draft.status === "review" && draft.target.kind === "observation" && (
                    <form action={routeUrl("/notes/new")} method="get">
                      <Stack gap="sm">
                        <input type="hidden" name="kind" value="observation" />
                        <input type="hidden" name="noteId" value={draft.noteId} />
                        <input type="hidden" name="repair" value="1" />
                        <TextInput
                          name="targetId"
                          label="Player ID to save to"
                          description="The ID at the end of the player page URL"
                          placeholder="Player ID"
                          required
                        />
                        <Button type="submit" variant="default">
                          Check the player and choose again
                        </Button>
                      </Stack>
                    </form>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Section>
      )}
      <Section title="Saved notes">
        {notes.items.length === 0 ? (
          <EmptyState
            icon={<IconNotebook />}
            title="No saved notes"
            description="Notes you write from a player, venue, or session page appear here."
          />
        ) : (
          <RowList>
            {notes.items.map((note) => (
              <RowLink
                key={note.id}
                href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
                label={
                  <Group component="span" gap="xs" wrap="nowrap">
                    <Text component="span" inherit lineClamp={1}>
                      {note.targetLabel}
                    </Text>
                    <Badge variant="default" size="sm" flex="none">
                      {noteKindLabels[note.target.kind]}
                    </Badge>
                  </Group>
                }
                description={
                  <>
                    <Text component="span" display="block" size="sm" lineClamp={2}>
                      {note.excerpt || "No content"}
                    </Text>
                    Updated {formatDateTime(note.updatedAt, timezone)}
                  </>
                }
              />
            ))}
          </RowList>
        )}
        <MoreLink
          href={
            notes.nextCursor ? routeUrl("/notes", { query: { cursor: notes.nextCursor } }) : null
          }
        />
      </Section>
    </Stack>
  );
}
