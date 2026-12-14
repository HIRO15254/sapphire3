import { Alert, Button, Stack, Text, Title } from "@mantine/core";
import { useShared } from "@void/react";
import { useEffect, useState } from "react";
import { NoteComposer } from "../../src/components/notes/NoteComposer";
import { drafts } from "../../src/lib/drafts";
import { newId } from "../../src/shared/ids";
import type { Props } from "./new.server";

export default function NewNotePage(props: Props) {
  const { timezone } = useShared();
  const [noteId, setNoteId] = useState<string | null>(null);
  const [repair, setRepair] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const query = new URL(window.location.href).searchParams;
    // 初回の入力欄はブラウザの描画準備後に開く。
    const frame = window.requestAnimationFrame(() => {
      setNoteId(query.get("noteId") || newId());
      setRepair(query.get("repair") === "1");
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return (
    <Stack>
      <Title order={2}>メモを書く</Title>
      {error && <Alert color="red">{error}</Alert>}
      {repair ? (
        <>
          <Text>保存先を「{props.targetLabel}」に変更します。同卓記録との関連は外します。</Text>
          <Button
            onClick={() => {
              void (async () => {
                if (!noteId) {
                  return;
                }
                try {
                  const draft = await drafts.get(props.ownerId, noteId);
                  if (!draft) {
                    setError("この本人の下書きが見つかりません。");
                    return;
                  }
                  await drafts.put({
                    ...draft,
                    target: { ...props.target, encounterId: null },
                    targetLabel: props.targetLabel,
                    status: "local",
                    targetState: "ready",
                    message: undefined,
                    generation: draft.generation + 1,
                  });
                  setRepair(false);
                } catch {
                  setError("下書きの保存先を変更できませんでした。原文はそのまま残っています。");
                }
              })();
            }}
          >
            この人物を保存先にする
          </Button>
        </>
      ) : noteId ? (
        <NoteComposer
          ownerId={props.ownerId}
          noteId={noteId}
          note={null}
          target={props.target}
          targetLabel={props.targetLabel}
          highlights={props.highlights.highlights}
          encounterChoices={props.encounterChoices}
          timezone={timezone}
          autoFocus
        />
      ) : (
        <Text>入力欄を準備しています…</Text>
      )}
    </Stack>
  );
}
