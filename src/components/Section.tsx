import { Group, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";

/** 画面の中の1区画。見出しと、その右の操作（追加・編集）を1行に並べる。 */
export function Section({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Stack component="section" gap="sm">
      <Group justify="space-between" wrap="nowrap" mih={36}>
        <Title order={2} size="h4">
          {title}
        </Title>
        {action}
      </Group>
      {children}
    </Stack>
  );
}
