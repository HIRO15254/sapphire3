import type { BadgeProps } from "@mantine/core";
import { Badge } from "@mantine/core";
import type { Tag } from "../shared/types";

/** 人物タグ。色はタグ定義の色（Mantine の色名）。 */
export function TagBadge({ tag, ...props }: BadgeProps & { tag: Pick<Tag, "name" | "color"> }) {
  return (
    <Badge color={tag.color} variant="light" size="sm" {...props}>
      {tag.name}
    </Badge>
  );
}
