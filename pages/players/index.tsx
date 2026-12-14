import { Alert, Group, NavLink, Stack, Text, TextInput, Title } from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { useActionState, useOptimistic, useState } from "react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { SubmitButton } from "../../src/components/SubmitButton";
import { TagBadge } from "../../src/components/TagBadge";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { formString } from "../../src/lib/form-data";
import { playerLabel } from "../../src/lib/labels";
import { newId } from "../../src/shared/ids";
import { formatDateTime } from "../../src/shared/time";
import type { PlayerListItem } from "../../src/shared/types";
import type { Props } from "./index.server";

export default function PlayersPage({ players, tags }: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [filter, setFilter] = useState("");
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
        return result.ok
          ? { error: null, name: "" }
          : { error: actionErrorMessage(result.error), name: rawName };
      } catch {
        await attempt(() => router.refresh({ resolveOn: "data" }));
        return {
          error: "登録結果を確認できませんでした。一覧を確認してから再操作してください。",
          name: rawName,
        };
      }
    },
    { error: null, name: "" },
  );
  const visible = items.filter((player) =>
    (player.name ?? "").toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );

  return (
    <Stack gap="md">
      <Title order={2}>プレイヤー</Title>
      <form action={submit}>
        <Stack gap="xs">
          {state.error && <Alert color="red">{state.error}</Alert>}
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              name="name"
              label="プレイヤーを登録"
              description="名前が空なら仮登録します"
              maxLength={100}
              defaultValue={state.name}
              flex={1}
            />
            <SubmitButton>登録</SubmitButton>
          </Group>
        </Stack>
      </form>
      <TextInput
        label="名前で絞り込み"
        description="このページで読み込んだプレイヤーが対象です"
        value={filter}
        onChange={(event) => setFilter(event.currentTarget.value)}
      />
      {visible.length === 0 ? (
        <Text c="dimmed">該当するプレイヤーはいません。</Text>
      ) : (
        <Stack gap="sm">
          {visible.map((player) => (
            <Stack key={player.id} gap={4}>
              <NavLink
                component={Link}
                disabled={!players.items.some((item) => item.id === player.id)}
                href={routeUrl("/players/[playerId]", { params: { playerId: player.id } })}
                label={playerLabel(player.name, player.last?.clue ?? player.id.slice(0, 8))}
                description={
                  player.last
                    ? `${player.last.venueName}・${formatDateTime(player.last.joinedAt, timezone)}`
                    : "同卓歴なし"
                }
              />
              <Group gap="xs">
                {tags
                  .filter((tag) => player.tagIds.includes(tag.id))
                  .map((tag) => (
                    <TagBadge key={tag.id} tag={tag} />
                  ))}
              </Group>
            </Stack>
          ))}
        </Stack>
      )}
      <MoreLink
        href={
          players.nextCursor
            ? routeUrl("/players", { query: { cursor: players.nextCursor } })
            : null
        }
      />
    </Stack>
  );
}
