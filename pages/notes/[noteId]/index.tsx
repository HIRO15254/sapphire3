import { ActionIcon, Button, Collapse, Divider, Stack, Text, TextInput } from "@mantine/core";
import { Link, usePageQuery, useRouter, useShared } from "@void/react";
import { IconHistory } from "@tabler/icons-react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../../src/components/DeleteButton";
import { PageHeader } from "../../../src/components/PageHeader";
import { NoteComposer } from "../../../src/components/notes/NoteComposer";
import { noteKindLabels } from "../../../src/lib/labels";
import { noteTargetUrl } from "../../../src/lib/note-target";
import { formatDateTime } from "../../../src/shared/time";
import type { Props } from "./index.server";

export default function NotePage(props: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [version, setVersion] = useState(props.note.version);
  const query = usePageQuery();
  const playerId = typeof query.player === "string" ? query.player : null;
  const [target, setTarget] = useState(props.note.target);
  // 付け替え先を確認して戻ってきたとき（?player=…）は、開いたままにする。
  const [retargeting, setRetargeting] = useState(playerId !== null);
  return (
    <Stack gap="md">
      <PageHeader
        title={noteKindLabels[props.note.target.kind]}
        back={noteTargetUrl(props.note.target)}
      >
        <ActionIcon
          component={Link}
          href={routeUrl("/notes/[noteId]/history", { params: { noteId: props.note.id } })}
          variant="default"
          size="input-md"
          aria-label="Edit history"
        >
          <IconHistory size={18} />
        </ActionIcon>
      </PageHeader>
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
        encounterChoices={props.encounterChoices}
        highlights={props.highlights.highlights}
        timezone={timezone}
        onSaved={(saved) => setVersion(saved.version)}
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
              <form
                method="get"
                action={routeUrl("/notes/[noteId]", { params: { noteId: props.note.id } })}
              >
                <Stack gap="sm">
                  <TextInput
                    name="player"
                    label="Player ID to move to"
                    description="The ID at the end of the player page URL"
                    placeholder="Player ID"
                    defaultValue={playerId ?? ""}
                    required
                  />
                  <Button type="submit" variant="default">
                    Check encounters
                  </Button>
                </Stack>
              </form>
              {playerId && playerId !== target.targetId && (
                <Button
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Move this note to the specified player? The text is kept, but the note will no longer be linked to an encounter.",
                      )
                    ) {
                      return;
                    }
                    setTarget({ kind: "observation", targetId: playerId, encounterId: null });
                  }}
                >
                  Move to this player
                </Button>
              )}
            </Stack>
          </Collapse>
        </Stack>
      )}
      <DeleteButton
        kind="note"
        id={props.note.id}
        version={version}
        fullWidth
        onDeleted={async () => {
          await router.visit("/notes", { resolveOn: "data" });
        }}
      >
        Delete this note
      </DeleteButton>
    </Stack>
  );
}
