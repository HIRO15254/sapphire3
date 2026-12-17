import {
  ActionIcon,
  Alert,
  Button,
  Divider,
  Paper,
  SimpleGrid,
  Stack,
  Stat,
  Tabs,
  Text,
  TextInput,
} from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { IconPencil } from "@tabler/icons-react";
import { startTransition, useActionState, useOptimistic, useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { MoreLink } from "../../src/components/MoreLink";
import { PageHeader } from "../../src/components/PageHeader";
import { PlayerName } from "../../src/components/PlayerName";
import { RowLink, RowList } from "../../src/components/RowList";
import { Section } from "../../src/components/Section";
import { Sheet } from "../../src/components/Sheet";
import { SubmitButton } from "../../src/components/SubmitButton";
import { NoteEditor } from "../../src/components/editor/NoteEditor";
import { PlayerTags } from "../../src/components/players/PlayerTags";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { newNoteUrl, noteUrl } from "../../src/lib/note-target";
import { formString } from "../../src/lib/form-data";
import { formatDateTime, formatDuration } from "../../src/shared/time";
import type { Props } from "./[playerId].server";

export default function PlayerPage(props: Props) {
  return <PlayerDetailPage key={props.player.id} {...props} />;
}

function PlayerDetailPage(props: Props) {
  const {
    player,
    tags,
    tagIds,
    summary,
    totalMs,
    sessionCount,
    tab,
    observations,
    encounters,
    nextCursor,
    highlights,
  } = props;
  const { timezone } = useShared();
  const router = useRouter();
  const params = { playerId: player.id };
  const [editing, setEditing] = useState(false);
  const [name, setName] = useOptimistic(player.name);
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, data: FormData) => {
      const rawName = formString(data, "name");
      const nextName = rawName.trim() || null;
      setName(nextName);
      try {
        const result = await action("/players/[playerId]?rename", {
          params,
          data: { expectedVersion: player.version, name: nextName },
        });
        if (!result.ok) {
          return { error: actionErrorMessage(result.error), name: rawName };
        }
        setEditing(false);
        return { error: null, name: rawName };
      } catch {
        await attempt(() => router.refresh({ resolveOn: "data" }));
        return {
          error: "Couldn't confirm the change. Check the latest name.",
          name: rawName,
        };
      }
    },
    { error: null, name: player.name ?? "" },
  );

  return (
    <Stack gap="lg">
      <PageHeader
        title={<PlayerName name={name} playerId={player.id} />}
        back={routeUrl("/players")}
      >
        <ActionIcon
          variant="default"
          size="input-md"
          aria-label="Edit player"
          onClick={() => setEditing(true)}
        >
          <IconPencil size={18} />
        </ActionIcon>
      </PageHeader>

      {totalMs === null ? (
        <Text size="sm">No encounters yet.</Text>
      ) : (
        <SimpleGrid cols={2} spacing="sm">
          <Paper withBorder p="sm">
            <Stat label="Total time together" value={formatDuration(totalMs)} />
          </Paper>
          <Paper withBorder p="sm">
            <Stat label="Sessions together" value={sessionCount ?? 0} />
          </Paper>
        </SimpleGrid>
      )}

      <Section title="Tags">
        <PlayerTags key={player.id} playerId={player.id} tags={tags} tagIds={tagIds} />
      </Section>

      <Section
        title="Summary"
        action={
          <Button
            component={Link}
            href={
              summary
                ? noteUrl({ kind: "summary", targetId: player.id }, summary.id)
                : newNoteUrl({ kind: "summary", targetId: player.id })
            }
            variant="default"
            size="sm"
          >
            {summary ? "Edit" : "Write a summary"}
          </Button>
        }
      >
        {summary ? (
          <NoteEditor
            value={summary.markdown}
            highlights={highlights.highlights}
            readOnly
            minHeight="0"
          />
        ) : (
          <Text size="sm">Sum up how this player plays in a single note.</Text>
        )}
      </Section>

      <Stack gap="sm">
        <Tabs
          value={tab}
          onChange={(next) => {
            if (next !== "observations" && next !== "encounters") {
              return;
            }
            startTransition(async () => {
              await attempt(() =>
                router.visit(routeUrl("/players/[playerId]", { params, query: { tab: next } }), {
                  resolveOn: "data",
                }),
              );
            });
          }}
        >
          <Tabs.List grow>
            <Tabs.Tab value="observations">Observations</Tabs.Tab>
            <Tabs.Tab value="encounters">Encounters</Tabs.Tab>
          </Tabs.List>
        </Tabs>
        {tab === "observations" ? (
          observations.length === 0 ? (
            <Text size="sm">No observations yet.</Text>
          ) : (
            <RowList>
              {observations.map((note) => (
                <RowLink
                  key={note.id}
                  href={noteUrl(note.target, note.id)}
                  label={note.excerpt || "No content"}
                  description={`${note.observedAt === null ? "Created" : "Observed"} ${formatDateTime(note.observedAt ?? note.createdAt, timezone)}`}
                />
              ))}
            </RowList>
          )
        ) : encounters.length === 0 ? (
          <Text size="sm">No encounters yet.</Text>
        ) : (
          <RowList>
            {encounters.map((encounter) => (
              <RowLink
                key={encounter.id}
                href={routeUrl("/sessions/[sessionId]", {
                  params: { sessionId: encounter.sessionId },
                })}
                label={encounter.venueName}
                description={
                  <>
                    {formatDateTime(encounter.joinedAt, timezone)} 〜{" "}
                    {encounter.effectiveLeftAt === null
                      ? "At table"
                      : formatDateTime(encounter.effectiveLeftAt, timezone)}
                    {encounter.seat !== null && ` · Seat ${encounter.seat}`}
                    {encounter.clue && (
                      <>
                        <br />
                        {encounter.clue}
                      </>
                    )}
                  </>
                }
                value={
                  <Text size="sm" flex="none">
                    {formatDuration(encounter.durationMs)}
                  </Text>
                }
              />
            ))}
          </RowList>
        )}
        <MoreLink
          href={
            nextCursor
              ? routeUrl("/players/[playerId]", { params, query: { tab, cursor: nextCursor } })
              : null
          }
        />
      </Stack>

      <Sheet opened={editing} onClose={() => setEditing(false)} title="Edit player">
        <Stack gap="md">
          <form action={submit}>
            <Stack gap="md">
              {state.error && <Alert color="red">{state.error}</Alert>}
              <TextInput
                name="name"
                label="Name"
                description="Leave empty to go back to Anonymous"
                placeholder="Name"
                defaultValue={state.name}
                maxLength={100}
              />
              <SubmitButton fullWidth>Rename</SubmitButton>
            </Stack>
          </form>
          <Divider />
          <DeleteButton
            kind="player"
            id={player.id}
            version={player.version}
            fullWidth
            onDeleted={async () => {
              await router.visit("/players", { resolveOn: "data" });
            }}
          >
            Delete this player
          </DeleteButton>
        </Stack>
      </Sheet>
    </Stack>
  );
}
