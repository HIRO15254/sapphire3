import { Stack, Text, Title } from "@mantine/core";
import { useShared } from "@void/react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../src/components/MoreLink";
import { TrashRow } from "../src/components/trash/TrashRow";
import type { Props } from "./trash.server";

export default function TrashPage({ trash }: Props) {
  const { timezone } = useShared();
  return (
    <Stack>
      <Title order={2}>ごみ箱</Title>
      {trash.items.length === 0 && <Text c="dimmed">削除した記録はありません。</Text>}
      {trash.items.map((item) => (
        <TrashRow key={`${item.kind}:${item.id}`} item={item} timezone={timezone} />
      ))}
      <MoreLink
        href={trash.nextCursor ? routeUrl("/trash", { query: { cursor: trash.nextCursor } }) : null}
      />
    </Stack>
  );
}
