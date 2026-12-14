import { Anchor, Stack, Text, Title } from "@mantine/core";
import { Link, useShared } from "@void/react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../../src/components/MoreLink";
import { NoteEditor } from "../../../src/components/editor/NoteEditor";
import { formatDateTime } from "../../../src/shared/time";
import type { Props } from "./history.server";

export default function NoteHistoryPage({ note, versions, selected, highlights }: Props) {
  const { timezone } = useShared();
  return (
    <Stack>
      <Title order={2}>{note.targetLabel} の編集履歴</Title>
      <Anchor component={Link} href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}>
        現在のメモへ
      </Anchor>
      {versions.items.map((version) => (
        <Anchor
          key={version.version}
          component={Link}
          href={routeUrl("/notes/[noteId]/history", {
            params: { noteId: note.id },
            query: { version: version.version },
          })}
        >
          第{version.version}版 — {formatDateTime(version.savedAt, timezone)}
        </Anchor>
      ))}
      <MoreLink
        href={
          versions.nextCursor
            ? routeUrl("/notes/[noteId]/history", {
                params: { noteId: note.id },
                query: { cursor: versions.nextCursor },
              })
            : null
        }
      />
      {selected ? (
        <>
          <Title order={3}>第{selected.version}版</Title>
          <Text size="sm">{formatDateTime(selected.savedAt, timezone)}（閲覧のみ）</Text>
          <NoteEditor value={selected.markdown} highlights={highlights.highlights} readOnly />
        </>
      ) : (
        <Text c="dimmed">閲覧する版を選んでください。</Text>
      )}
    </Stack>
  );
}
