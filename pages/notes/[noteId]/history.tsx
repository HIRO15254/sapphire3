import { EmptyState, Stack, Text } from "@mantine/core";
import { useShared } from "@void/react";
import { IconCheck, IconHistory } from "@tabler/icons-react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../../src/components/MoreLink";
import { PageHeader } from "../../../src/components/PageHeader";
import { RowLink, RowList } from "../../../src/components/RowList";
import { Section } from "../../../src/components/Section";
import { NoteEditor } from "../../../src/components/editor/NoteEditor";
import { formatDateTime } from "../../../src/shared/time";
import type { Props } from "./history.server";

export default function NoteHistoryPage({ note, versions, selected, highlights }: Props) {
  const { timezone } = useShared();
  return (
    <Stack gap="lg">
      <PageHeader
        title="Edit history"
        back={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
      />
      <Text fw={600}>{note.targetLabel}</Text>
      {versions.items.length === 0 ? (
        <EmptyState icon={<IconHistory />} title="No earlier versions yet" />
      ) : (
        <Stack gap="sm">
          <RowList>
            {versions.items.map((version) => (
              <RowLink
                key={version.version}
                href={routeUrl("/notes/[noteId]/history", {
                  params: { noteId: note.id },
                  query: { version: version.version },
                })}
                label={`Version ${version.version}`}
                description={formatDateTime(version.savedAt, timezone)}
                aria-current={selected?.version === version.version ? "true" : undefined}
                value={
                  selected?.version === version.version ? (
                    <IconCheck size={18} aria-label="Viewing" />
                  ) : undefined
                }
              />
            ))}
          </RowList>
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
        </Stack>
      )}
      {selected ? (
        <Section title={`Version ${selected.version}`}>
          <Text size="sm">{formatDateTime(selected.savedAt, timezone)}(view only)</Text>
          <NoteEditor value={selected.markdown} highlights={highlights.highlights} readOnly />
        </Section>
      ) : (
        versions.items.length > 0 && <Text size="sm">Choose a version to view.</Text>
      )}
    </Stack>
  );
}
