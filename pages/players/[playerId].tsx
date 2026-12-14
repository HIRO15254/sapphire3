import { Alert, Button, Group, NavLink, Stack, Text, TextInput, Title } from "@mantine/core";
import { action, Link, useRouter, useShared } from "@void/react";
import { useActionState, useOptimistic } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { MoreLink } from "../../src/components/MoreLink";
import { SubmitButton } from "../../src/components/SubmitButton";
import { NoteEditor } from "../../src/components/editor/NoteEditor";
import { PlayerTagButton } from "../../src/components/players/PlayerTagButton";
import { actionErrorMessage } from "../../src/lib/action-error";
import { formString } from "../../src/lib/form-data";
import { playerLabel } from "../../src/lib/labels";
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
  const [name, setName] = useOptimistic(player.name);
  const [state, submit] = useActionState(
    async (previous: { error: string | null; name: string; version: number }, data: FormData) => {
      const rawName = formString(data, "name");
      const nextName = rawName.trim() || null;
      setName(nextName);
      try {
        const result = await action("/players/[playerId]?rename", {
          params,
          data: { expectedVersion: previous.version, name: nextName },
        });
        return result.ok
          ? { error: null, name: rawName, version: previous.version + 1 }
          : { ...previous, error: actionErrorMessage(result.error), name: rawName };
      } catch {
        await router.refresh({ resolveOn: "data" });
        return {
          ...previous,
          error: "変更結果を確認できませんでした。最新の名前を確認してください。",
          name: rawName,
        };
      }
    },
    { error: null, name: player.name ?? "", version: player.version },
  );

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={2}>{playerLabel(name, player.id.slice(0, 8))}</Title>
        <DeleteButton
          kind="player"
          id={player.id}
          version={player.version}
          onDeleted={async () => {
            await router.visit("/players", { resolveOn: "data" });
          }}
        />
      </Group>
      <form action={submit}>
        <Stack gap="xs">
          {state.error && <Alert color="red">{state.error}</Alert>}
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              name="name"
              label="名前"
              description="空にすると仮登録に戻ります"
              defaultValue={state.name}
              maxLength={100}
              flex={1}
            />
            <SubmitButton>変更</SubmitButton>
          </Group>
        </Stack>
      </form>
      <Text>
        {totalMs === null
          ? "同卓歴なし"
          : `総同卓時間 ${formatDuration(totalMs)}・${sessionCount ?? 0}セッション`}
      </Text>
      <Title order={3}>人物タグ</Title>
      {tags.length === 0 ? (
        <Button component={Link} href={routeUrl("/settings")} variant="light">
          設定でタグを作る
        </Button>
      ) : (
        <Group gap="xs">
          {tags.map((tag) => (
            <PlayerTagButton
              key={`${player.id}:${tag.id}`}
              playerId={player.id}
              tag={tag}
              attached={tagIds.includes(tag.id)}
            />
          ))}
        </Group>
      )}
      <Title order={3}>まとめ</Title>
      {summary ? (
        <>
          <NoteEditor value={summary.markdown} highlights={highlights.highlights} readOnly />
          <Button
            component={Link}
            href={routeUrl("/notes/[noteId]", { params: { noteId: summary.id } })}
            variant="light"
          >
            まとめを編集
          </Button>
        </>
      ) : (
        <Button
          component={Link}
          href={routeUrl("/notes/new", { query: { kind: "summary", targetId: player.id } })}
          variant="light"
        >
          まとめを書く
        </Button>
      )}
      <Button
        component={Link}
        href={routeUrl("/notes/new", { query: { kind: "observation", targetId: player.id } })}
      >
        観測を書く
      </Button>
      <Group>
        <Button
          component={Link}
          href={routeUrl("/players/[playerId]", { params, query: { tab: "observations" } })}
          variant={tab === "observations" ? "filled" : "default"}
          aria-current={tab === "observations" ? "page" : undefined}
        >
          観測
        </Button>
        <Button
          component={Link}
          href={routeUrl("/players/[playerId]", { params, query: { tab: "encounters" } })}
          variant={tab === "encounters" ? "filled" : "default"}
          aria-current={tab === "encounters" ? "page" : undefined}
        >
          同卓記録
        </Button>
      </Group>
      {tab === "observations" ? (
        observations.length === 0 ? (
          <Text c="dimmed">観測はありません。</Text>
        ) : (
          observations.map((note) => (
            <NavLink
              key={note.id}
              component={Link}
              href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
              label={note.excerpt || "本文なし"}
              description={`${note.observedAt === null ? "作成" : "観測"} ${formatDateTime(note.observedAt ?? note.createdAt, timezone)}`}
            />
          ))
        )
      ) : encounters.length === 0 ? (
        <Text c="dimmed">同卓記録はありません。</Text>
      ) : (
        encounters.map((encounter) => (
          <NavLink
            key={encounter.id}
            component={Link}
            href={routeUrl("/sessions/[sessionId]", { params: { sessionId: encounter.sessionId } })}
            label={`${encounter.venueName}・${formatDuration(encounter.durationMs)}`}
            description={
              <Stack gap={2}>
                <Text size="sm">
                  {formatDateTime(encounter.joinedAt, timezone)} 〜{" "}
                  {encounter.effectiveLeftAt === null
                    ? "同卓中"
                    : formatDateTime(encounter.effectiveLeftAt, timezone)}
                </Text>
                {encounter.clue && <Text size="sm">{encounter.clue}</Text>}
              </Stack>
            }
          />
        ))
      )}
      <MoreLink
        href={
          nextCursor
            ? routeUrl("/players/[playerId]", { params, query: { tab, cursor: nextCursor } })
            : null
        }
      />
    </Stack>
  );
}
