import type { PillProps } from "@mantine/core";
import { Box, Pill } from "@mantine/core";
import type { Tag } from "../shared/types";

/**
 * 人物タグ。どの画面でも同じ形（色の点 + 名前）で出す。違うのは大きさだけ。
 * 色はタグ定義の色（Mantine の色名）。タグ名は利用者が付けた表記のまま出す。
 */
export function TagPill({
  tag,
  ...props
}: Omit<PillProps, "children" | "size" | "radius"> & {
  tag: Pick<Tag, "name" | "color">;
  /** 一覧は sm、卓の枠は xs、選択中の人物のタグ欄（主役として見せる場所）は md */
  size?: "xs" | "sm" | "md";
}) {
  return (
    <Pill size="sm" radius="sm" {...props}>
      <Box
        component="span"
        display="inline-block"
        w="0.6em"
        h="0.6em"
        mr="0.45em"
        bdrs="50%"
        bg={`var(--mantine-color-${tag.color}-filled)`}
      />
      {tag.name}
    </Pill>
  );
}
