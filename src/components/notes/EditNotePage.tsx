import { Button, Collapse, Divider, Stack, Text, TextInput } from "@mantine/core";
import { useRouter, useShared } from "@void/react";
import { useState } from "react";
import { noteKindLabels } from "../../lib/labels";
import { noteTargetUrl, noteTrashKind, noteUrl } from "../../lib/note-target";
import { formatDateTime } from "../../shared/time";
import type { HighlightSettings, NoteDetail } from "../../shared/types";
import { DeleteButton } from "../DeleteButton";
import { PageHeader } from "../PageHeader";
import { NoteComposer } from "./NoteComposer";

type Props = {
  ownerId: string;
  note: NoteDetail;
  targetLabel: string;
  highlights: HighlightSettings;
};

/** 保存済みのメモの画面（人物・店舗・セッションの下で共通）。観測は別の人物へ移せる。 */
export function EditNotePage(props: Props) {
  // 観測を別の人物へ移したら、移り先の画面の値（対象名など）で開き直す。
  return <NoteBody key={props.note.target.targetId} {...props} />;
}

function NoteBody(props: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [version, setVersion] = useState(props.note.version);
  const [target, setTarget] = useState(props.note.target);
  const [retargeting, setRetargeting] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const moveTo = playerId.trim();
  return (
    <Stack gap="md">
      <PageHeader
        title={noteKindLabels[props.note.target.kind]}
        back={noteTargetUrl(props.note.target)}
      />
      <Text size="xs">
        Created {formatDateTime(props.note.createdAt, timezone)} · Updated{" "}
        {formatDateTime(props.note.updatedAt, timezone)}
      </Text>
      <NoteComposer
        key={props.note.id}
        ownerId={props.ownerId}
        noteId={props.note.id}
        note={props.note}
        target={target}
        targetLabel={props.targetLabel}
        highlights={props.highlights.highlights}
        timezone={timezone}
        onSaved={(saved) => {
          setVersion(saved.version);
          // 別の人物へ移した観測は、移り先の人物の下の画面で開き直す。
          if (target.targetId !== props.note.target.targetId) {
            void router.visit(noteUrl(target, props.note.id));
          }
        }}
      />
      <Divider />
      {props.note.target.kind === "observation" && (
        <Stack gap="sm">
          <Button
            variant="default"
            aria-expanded={retargeting}
            onClick={() => setRetargeting(!retargeting)}
          >
            Move to another player
          </Button>
          <Collapse expanded={retargeting}>
            <Stack gap="sm">
              <TextInput
                label="Player ID to move to"
                description="The ID at the end of the player page URL"
                placeholder="Player ID"
                value={playerId}
                onChange={(event) => setPlayerId(event.currentTarget.value)}
              />
              <Button
                variant="default"
                disabled={moveTo === "" || moveTo === target.targetId}
                onClick={() => {
                  if (window.confirm("Move this note to the specified player?")) {
                    setTarget({ kind: "observation", targetId: moveTo });
                  }
                }}
              >
                Move to this player
              </Button>
            </Stack>
          </Collapse>
        </Stack>
      )}
      <DeleteButton
        kind={noteTrashKind(props.note.target)}
        id={props.note.id}
        version={version}
        fullWidth
        onDeleted={async () => {
          await router.visit(noteTargetUrl(props.note.target), { resolveOn: "data" });
        }}
      >
        Delete this note
      </DeleteButton>
    </Stack>
  );
}
