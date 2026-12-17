import { Alert, Anchor, Badge, Button, EmptyState, Group, Paper, Stack, Text } from "@mantine/core";
import { Link, useShared } from "@void/react";
import { IconNotebook } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { routeUrl } from "void/routes";
import { PageHeader } from "../../src/components/PageHeader";
import { NoteComposer } from "../../src/components/notes/NoteComposer";
import { discardAutosave } from "../../src/components/notes/autosave";
import { drafts } from "../../src/lib/drafts";
import type { Draft } from "../../src/lib/drafts";
import { noteUrl } from "../../src/lib/note-target";
import type { Props } from "./drafts.server";

/** この端末にだけ残っている下書き。サーバーに送れていない原稿の続きを書き、要確認の原稿を見直す。 */
export default function DraftsPage({ ownerId }: Props) {
  const { timezone } = useShared();
  // 端末の下書きはマウント後に読む（SSR では分からない）。読み終わるまでは null。
  const [local, setLocal] = useState<Array<Draft> | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void drafts
      .list(ownerId)
      .then((items) => {
        if (active) {
          setLocal(items);
        }
      })
      .catch(() => {
        if (active) {
          setLocal([]);
          setError("Couldn't load the drafts on this device.");
        }
      });
    return () => {
      active = false;
    };
  }, [ownerId]);
  return (
    <Stack gap="lg">
      <PageHeader title="Drafts on this device" back={routeUrl("/settings")} />
      {error && <Alert color="red">{error}</Alert>}
      {local?.length === 0 && (
        <EmptyState
          icon={<IconNotebook />}
          title="No drafts"
          description="Notes that couldn't be sent to the server stay here until they're saved."
        />
      )}
      {local?.map((draft) => {
        const review = draft.status === "review";
        return (
          <Paper key={draft.noteId} withBorder p="md">
            <Stack gap="sm">
              <Group justify="space-between" wrap="nowrap" gap="sm">
                <Text fw={600} lineClamp={1}>
                  {draft.targetLabel}
                </Text>
                <Badge variant="dot" color={review ? "red" : "yellow"} size="sm" flex="none">
                  {review ? "Needs review" : "Saved on this device only"}
                </Badge>
              </Group>
              <Text size="sm" lineClamp={2}>
                {draft.markdown || "No content"}
              </Text>
              {draft.message && <Alert color="yellow">{draft.message}</Alert>}
              <Group gap="sm">
                <Button variant="default" size="sm" onClick={() => setOpened(draft.noteId)}>
                  Continue writing
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  c="red"
                  onClick={() => {
                    void (async () => {
                      if (
                        !window.confirm(
                          "Discard this draft from this device? Text that hasn't been sent will be lost.",
                        )
                      ) {
                        return;
                      }
                      try {
                        await discardAutosave(ownerId, draft.noteId, drafts);
                        setLocal((items) =>
                          (items ?? []).filter((item) => item.noteId !== draft.noteId),
                        );
                      } catch {
                        setError("Couldn't discard the draft.");
                      }
                    })();
                  }}
                >
                  Discard
                </Button>
              </Group>
              {opened === draft.noteId &&
                (draft.baseVersion !== null ? (
                  <Anchor component={Link} href={noteUrl(draft.target, draft.noteId)}>
                    Open the latest server version and draft
                  </Anchor>
                ) : (
                  <NoteComposer
                    ownerId={ownerId}
                    noteId={draft.noteId}
                    note={null}
                    target={draft.target}
                    targetLabel={draft.targetLabel}
                    timezone={timezone}
                    highlights={[]}
                  />
                ))}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}
