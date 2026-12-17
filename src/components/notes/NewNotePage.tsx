import { Stack, Text } from "@mantine/core";
import { useShared } from "@void/react";
import { useEffect, useState } from "react";
import { noteTargetUrl } from "../../lib/note-target";
import { newId } from "../../shared/ids";
import type { HighlightSettings, NoteTarget } from "../../shared/types";
import { PageHeader } from "../PageHeader";
import { NoteComposer } from "./NoteComposer";

/** 新しいメモを書く画面（人物・店舗・セッションの下で共通）。最初の保存でメモを作る。 */
export function NewNotePage(props: {
  ownerId: string;
  target: NoteTarget;
  targetLabel: string;
  highlights: HighlightSettings;
}) {
  const { timezone } = useShared();
  const [noteId, setNoteId] = useState<string | null>(null);
  useEffect(() => {
    // メモIDは端末で決める。初回の入力欄はブラウザの描画準備後に開く。
    const frame = window.requestAnimationFrame(() => setNoteId(newId()));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return (
    <Stack gap="md">
      <PageHeader title="Write a note" back={noteTargetUrl(props.target)} />
      {noteId ? (
        <NoteComposer
          ownerId={props.ownerId}
          noteId={noteId}
          note={null}
          target={props.target}
          targetLabel={props.targetLabel}
          highlights={props.highlights.highlights}
          timezone={timezone}
          linkSaved
          autoFocus
        />
      ) : (
        <Text size="sm">Preparing the editor…</Text>
      )}
    </Stack>
  );
}
