import { Alert, Button, EmptyState, Stack, Text, TextInput } from "@mantine/core";
import { action, usePageQuery, useRouter, useShared } from "@void/react";
import { IconPlus, IconSearch, IconUsers } from "@tabler/icons-react";
import { useActionState, useOptimistic, useState } from "react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { PageHeader } from "../../src/components/PageHeader";
import { PlayerName } from "../../src/components/PlayerName";
import { RowLink, RowList } from "../../src/components/RowList";
import { Sheet } from "../../src/components/Sheet";
import { SubmitButton } from "../../src/components/SubmitButton";
import { TagGroups } from "../../src/components/TagGroups";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { formString } from "../../src/lib/form-data";
import { newId } from "../../src/shared/ids";
import { formatDateTime } from "../../src/shared/time";
import type { PlayerListItem } from "../../src/shared/types";
import type { Props } from "./index.server";

export default function PlayersPage({ players, tags }: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const query = usePageQuery();
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [items, addPlayer] = useOptimistic(players.items, (current, player: PlayerListItem) => [
    player,
    ...current,
  ]);
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, data: FormData) => {
      const rawName = formString(data, "name");
      const name = rawName.trim() || null;
      const id = newId();
      addPlayer({ id, name, version: 1, tagIds: [], last: null });
      try {
        const result = await action("/players?create", { data: { id, name } });
        if (!result.ok) {
          return { error: actionErrorMessage(result.error), name: rawName };
        }
        setAdding(false);
        return { error: null, name: "" };
      } catch {
        await attempt(() => router.refresh({ resolveOn: "data" }));
        return {
          error: "Couldn't confirm the player was added. Check the list, then try again.",
          name: rawName,
        };
      }
    },
    { error: null, name: "" },
  );
  const visible = items.filter((player) =>
    (player.name ?? "").toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  // 絞り込みは読み込み済みの50件だけが対象。続きがあるときだけ、その旨を出す。
  const paged = Boolean(players.nextCursor) || typeof query.cursor === "string";

  return (
    <Stack gap="md">
      <PageHeader title="Players">
        <Button size="sm" leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
          Add
        </Button>
      </PageHeader>
      {items.length === 0 ? (
        <EmptyState
          icon={<IconUsers />}
          title="No players yet"
          description={'Add a player with "Add", or seat one at a table, and they\'ll appear here.'}
        />
      ) : (
        <>
          <TextInput
            aria-label="Filter by name"
            placeholder="Filter by name"
            description={paged ? "Only players loaded on this page are filtered" : undefined}
            leftSection={<IconSearch size={18} />}
            value={filter}
            onChange={(event) => setFilter(event.currentTarget.value)}
          />
          {visible.length === 0 ? (
            <Text size="sm">No matching players.</Text>
          ) : (
            <RowList>
              {visible.map((player) => {
                const attached = tags.filter((tag) => player.tagIds.includes(tag.id));
                return (
                  <RowLink
                    key={player.id}
                    // 登録の応答を待っている行は、まだ開けない
                    disabled={!players.items.some((item) => item.id === player.id)}
                    href={routeUrl("/players/[playerId]", { params: { playerId: player.id } })}
                    label={<PlayerName name={player.name} playerId={player.id} />}
                    description={
                      <>
                        {player.last
                          ? `${player.last.venueName}・${formatDateTime(player.last.joinedAt, timezone)}`
                          : "No encounters yet"}
                        {attached.length > 0 && <TagGroups tags={attached} mt={6} />}
                      </>
                    }
                  />
                );
              })}
            </RowList>
          )}
        </>
      )}
      <MoreLink
        href={
          players.nextCursor
            ? routeUrl("/players", { query: { cursor: players.nextCursor } })
            : null
        }
      />
      <Sheet opened={adding} onClose={() => setAdding(false)} title="Add player">
        <form action={submit}>
          <Stack gap="md">
            {state.error && <Alert color="red">{state.error}</Alert>}
            <TextInput
              name="name"
              label="Name"
              description="Leave empty to add as Anonymous"
              placeholder="Name"
              maxLength={100}
              defaultValue={state.name}
              data-autofocus
            />
            <SubmitButton fullWidth>Add</SubmitButton>
          </Stack>
        </form>
      </Sheet>
    </Stack>
  );
}
