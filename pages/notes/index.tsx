import { Alert, Anchor, Button, Group, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { Link, useShared } from "@void/react";
import { useEffect, useState } from "react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { NoteComposer } from "../../src/components/notes/NoteComposer";
import { discardAutosave } from "../../src/components/notes/autosave";
import { drafts } from "../../src/lib/drafts";
import type { Draft } from "../../src/lib/drafts";
import { formatDateTime } from "../../src/shared/time";
import type { Props } from "./index.server";

export default function NotesPage({ ownerId, notes }: Props) {
  const { timezone } = useShared();
  const [local, setLocal] = useState<Array<Draft>>([]);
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
          setError("端末の下書きを読み込めません。");
        }
      });
    return () => {
      active = false;
    };
  }, [ownerId]);
  return (
    <Stack>
      <Title order={2}>メモ</Title>
      {error && <Alert color="red">{error}</Alert>}
      {local.length > 0 && <Title order={3}>この端末の下書き</Title>}
      {local
        .filter((draft) => draft.ownerId === ownerId)
        .map((draft) => (
          <Paper key={draft.noteId} withBorder p="sm">
            <Stack gap="xs">
              <Text fw={600}>{draft.targetLabel}</Text>
              <Text size="xs">
                {draft.status === "review" || draft.targetState === "failed"
                  ? "要確認"
                  : "端末にのみ保存"}
              </Text>
              <Text lineClamp={2}>{draft.markdown || "（本文なし）"}</Text>
              {draft.message && (
                <Text size="sm" c="orange">
                  {draft.message}
                </Text>
              )}
              <Group>
                <Button variant="light" onClick={() => setOpened(draft.noteId)}>
                  開いて続きを書く
                </Button>
                <Button
                  variant="subtle"
                  color="red"
                  onClick={() => {
                    void (async () => {
                      if (
                        !window.confirm(
                          "この端末の下書きを破棄しますか？未送信の原文は失われます。",
                        )
                      ) {
                        return;
                      }
                      try {
                        await discardAutosave(ownerId, draft.noteId, drafts);
                        setLocal((items) => items.filter((item) => item.noteId !== draft.noteId));
                      } catch {
                        setError("下書きを破棄できませんでした。");
                      }
                    })();
                  }}
                >
                  破棄
                </Button>
              </Group>
              {opened === draft.noteId &&
                (draft.baseVersion !== null ? (
                  <Anchor
                    component={Link}
                    href={routeUrl("/notes/[noteId]", { params: { noteId: draft.noteId } })}
                  >
                    サーバーの最新版と下書きを開く
                  </Anchor>
                ) : (
                  <NoteComposer
                    ownerId={ownerId}
                    noteId={draft.noteId}
                    note={null}
                    target={draft.target}
                    targetLabel={draft.targetLabel}
                    targetState="ready"
                    sessionId={draft.sessionId}
                    timezone={timezone}
                    highlights={[]}
                  />
                ))}
              {draft.status === "review" && draft.target.kind === "observation" && (
                <form action={routeUrl("/notes/new")} method="get">
                  <Stack gap="xs">
                    <input type="hidden" name="kind" value="observation" />
                    <input type="hidden" name="noteId" value={draft.noteId} />
                    <input type="hidden" name="repair" value="1" />
                    <TextInput name="targetId" label="保存先の人物ID" required />
                    <Button type="submit" variant="default">
                      人物を確認して選び直す
                    </Button>
                  </Stack>
                </form>
              )}
            </Stack>
          </Paper>
        ))}
      <Title order={3}>保存されたメモ</Title>
      {notes.items.length === 0 && <Text c="dimmed">保存されたメモはありません。</Text>}
      {notes.items.map((note) => (
        <Paper key={note.id} withBorder p="sm">
          <Anchor
            component={Link}
            href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
          >
            {note.targetLabel}
          </Anchor>
          <Text lineClamp={3}>{note.excerpt || "（本文なし）"}</Text>
          <Text size="xs" c="dimmed">
            更新 {formatDateTime(note.updatedAt, timezone)}
          </Text>
        </Paper>
      ))}
      <MoreLink
        href={notes.nextCursor ? routeUrl("/notes", { query: { cursor: notes.nextCursor } }) : null}
      />
    </Stack>
  );
}
