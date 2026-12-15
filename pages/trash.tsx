import { EmptyState, Stack } from "@mantine/core";
import { useShared } from "@void/react";
import { IconTrash } from "@tabler/icons-react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../src/components/MoreLink";
import { PageHeader } from "../src/components/PageHeader";
import { TrashRow } from "../src/components/trash/TrashRow";
import type { Props } from "./trash.server";

export default function TrashPage({ trash }: Props) {
  const { timezone } = useShared();
  return (
    <Stack gap="md">
      <PageHeader title="Trash" back={routeUrl("/settings")} />
      {trash.items.length === 0 && (
        <EmptyState
          icon={<IconTrash />}
          title="Trash is empty"
          description="Deleted records stay here and can be restored."
        />
      )}
      {trash.items.map((item) => (
        <TrashRow key={`${item.kind}:${item.id}`} item={item} timezone={timezone} />
      ))}
      <MoreLink
        href={trash.nextCursor ? routeUrl("/trash", { query: { cursor: trash.nextCursor } }) : null}
      />
    </Stack>
  );
}
