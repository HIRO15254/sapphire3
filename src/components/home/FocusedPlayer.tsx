import { Anchor, Button, Group, ScrollArea, Stack, Text, Title } from "@mantine/core";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { playerLabel } from "../../lib/labels";
import { formatDuration } from "../../shared/time";
import type { HighlightRule, TablePlayer, Tag } from "../../shared/types";
import { NoteEditor } from "../editor/NoteEditor";
import { TagBadge } from "../TagBadge";

export function FocusedPlayer({
  player,
  tags,
  highlights,
  now,
  pending,
  busyTags,
  onTag,
  onObserve,
  onLeave,
}: {
  player: TablePlayer;
  tags: Array<Tag>;
  highlights: Array<HighlightRule>;
  now: number | null;
  pending: boolean;
  busyTags: Array<string>;
  onTag: (tagId: string, attached: boolean) => void;
  onObserve: () => void;
  onLeave: () => void;
}) {
  return (
    <Stack gap="xs" style={{ minHeight: 0, flex: 1 }}>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Title order={3}>
            {playerLabel(player.name, player.clue)}
            {!player.name && !player.clue ? ` · ${player.playerId.slice(0, 6)}` : ""}
          </Title>
          <Text size="sm">
            {pending ? (
              "同卓時間を確認中"
            ) : (
              <>
                総同卓{" "}
                {formatDuration(
                  player.totalMs + (now === null ? 0 : Math.max(0, now - player.asOf)),
                )}{" "}
                · {player.sessionCount}回
              </>
            )}
          </Text>
        </div>
        {!pending && (
          <Anchor
            size="sm"
            component={Link}
            href={routeUrl("/players/[playerId]", { params: { playerId: player.playerId } })}
          >
            人物詳細
          </Anchor>
        )}
      </Group>
      <Group gap={4}>
        {tags
          .filter((tag) => player.tagIds.includes(tag.id))
          .map((tag) => (
            <TagBadge key={tag.id} tag={tag} />
          ))}
      </Group>
      <ScrollArea.Autosize mah={72}>
        <Group gap={4}>
          {tags.map((tag) => (
            <Button
              key={tag.id}
              size="compact-xs"
              color={tag.color}
              variant={player.tagIds.includes(tag.id) ? "filled" : "outline"}
              disabled={pending || busyTags.includes(tag.id)}
              aria-pressed={player.tagIds.includes(tag.id)}
              onClick={() => onTag(tag.id, !player.tagIds.includes(tag.id))}
            >
              {tag.name}
            </Button>
          ))}
        </Group>
      </ScrollArea.Autosize>
      <ScrollArea style={{ flex: 1, minHeight: 40 }}>
        {player.summary ? (
          <>
            <NoteEditor
              value={player.summary.markdown}
              readOnly
              highlights={highlights}
              minHeight="0"
            />
            <Anchor
              size="sm"
              component={Link}
              href={routeUrl("/notes/[noteId]", { params: { noteId: player.summary.id } })}
            >
              まとめを編集
            </Anchor>
          </>
        ) : pending ? (
          <Text size="sm" c="dimmed">
            入卓を確認中です。観測の原稿は書き始められます。
          </Text>
        ) : (
          <Anchor
            component={Link}
            href={routeUrl("/notes/new", { query: { kind: "summary", targetId: player.playerId } })}
          >
            まとめを書く
          </Anchor>
        )}
      </ScrollArea>
      <Group grow>
        <Button onClick={onObserve}>観測を書く</Button>
        <Button variant="light" color="gray" disabled={pending} onClick={onLeave}>
          退卓
        </Button>
      </Group>
    </Stack>
  );
}
