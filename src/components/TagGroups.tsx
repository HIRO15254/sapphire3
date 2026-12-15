import type { GroupProps } from "@mantine/core";
import { Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { groupTags } from "../lib/tags";
import type { Tag } from "../shared/types";
import { TagPill } from "./TagPill";

/**
 * 人物に付いているタグの並び。同じカテゴリのタグを薄い枠で囲み、枠の先頭にカテゴリ名を出す。
 * カテゴリのないタグは囲まずに先に並べる。行の説明文の中にも置けるよう、要素はすべて span にする。
 */
export function TagGroups({
  tags,
  size = "sm",
  children,
  ...props
}: Omit<GroupProps, "children" | "component"> & {
  tags: Array<Tag>;
  size?: "sm" | "md";
  /** 並びの末尾に置くもの（付け外しのボタン） */
  children?: ReactNode;
}) {
  return (
    <Group component="span" gap={6} {...props}>
      {groupTags(tags).map((group) => {
        const pills = group.tags.map((tag) => <TagPill key={tag.id} tag={tag} size={size} />);
        return group.category === null ? (
          pills
        ) : (
          <Group
            key={group.category}
            component="span"
            gap={4}
            p={3}
            bd="1px solid var(--mantine-color-default-border)"
            bdrs="md"
          >
            <Text span size="xs" fw={600} px={4}>
              {group.category}
            </Text>
            {pills}
          </Group>
        );
      })}
      {children}
    </Group>
  );
}
