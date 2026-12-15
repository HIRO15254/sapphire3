import { Group, Text, VisuallyHidden } from "@mantine/core";
import { IconClock, IconRepeat } from "@tabler/icons-react";
import { formatHours } from "../../shared/time";
import type { TablePlayer, Tag } from "../../shared/types";
import type { TagFields, TagSaveResult } from "../TagForm";
import { TagPicker } from "../TagPicker";

/** 席で選んだ1人のシートの上部（総同卓時間・同卓セッション数）と人物タグ。名前はシートの見出しに、まとめの入力欄はこの下に置く。 */
export function FocusedPlayer({
  player,
  tags,
  now,
  pending,
  busyTags,
  onTag,
  onCreateTag,
}: {
  player: TablePlayer;
  tags: Array<Tag>;
  now: number | null;
  pending: boolean;
  busyTags: Array<string>;
  onTag: (tagId: string, attached: boolean) => void;
  onCreateTag: (fields: TagFields) => Promise<TagSaveResult>;
}) {
  return (
    <>
      {/* 入卓を確認中は、まだ集計がない。 */}
      {!pending && (
        <Group gap="md">
          <Group gap={4} wrap="nowrap">
            <IconClock size={14} aria-hidden />
            <VisuallyHidden>Total time together</VisuallyHidden>
            <Text size="sm">
              {formatHours(player.totalMs + (now === null ? 0 : Math.max(0, now - player.asOf)))}
            </Text>
          </Group>
          <Group gap={4} wrap="nowrap">
            <IconRepeat size={14} aria-hidden />
            <VisuallyHidden>Sessions together</VisuallyHidden>
            <Text size="sm">{player.sessionCount}</Text>
          </Group>
        </Group>
      )}
      <TagPicker
        tags={tags}
        value={player.tagIds}
        busy={busyTags}
        disabled={pending}
        onChange={onTag}
        onCreate={onCreateTag}
      />
    </>
  );
}
