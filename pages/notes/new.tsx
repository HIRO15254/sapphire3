import { Alert, Button, Stack, Text } from "@mantine/core";
import { useShared } from "@void/react";
import { useEffect, useState } from "react";
import { NoteComposer } from "../../src/components/notes/NoteComposer";
import { PageHeader } from "../../src/components/PageHeader";
import { repairAutosaveTarget } from "../../src/components/notes/autosave";
import { drafts } from "../../src/lib/drafts";
import { noteTargetUrl } from "../../src/lib/note-target";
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
    <Stack gap="md">
      <PageHeader title="Write a note" back={noteTargetUrl(props.target)} />
      {error && <Alert color="red">{error}</Alert>}
      {repair ? (
        <>
          <Text size="sm">
            {`Move this note to "${props.targetLabel}". It will no longer be linked to an encounter.`}
          </Text>
          <Button
            onClick={() => {
              void (async () => {
                if (!noteId) {
                  return;
                }
                try {
                  const draft = await drafts.get(props.ownerId, noteId);
                  if (!draft) {
                    setError("Couldn't find this draft.");
                    return;
                  }
                  await repairAutosaveTarget(
                    draft,
                    { ...props.target, encounterId: null },
                    props.targetLabel,
                    drafts,
                  );
                  setRepair(false);
                } catch {
                  setError("Couldn't change where the draft is saved. Your text is unchanged.");
                }
              })();
            }}
          >
            Save to this player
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
        <Text size="sm">Preparing the editor…</Text>
      )}
    </Stack>
  );
}
