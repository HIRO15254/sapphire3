import { Anchor, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { Link, usePageQuery, useRouter, useShared } from "@void/react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../../src/components/DeleteButton";
import { NoteComposer } from "../../../src/components/notes/NoteComposer";
import { formatDateTime } from "../../../src/shared/time";
import type { Props } from "./index.server";

export default function NotePage(props: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [version, setVersion] = useState(props.note.version);
  const query = usePageQuery();
  const playerId = typeof query.player === "string" ? query.player : null;
  const [target, setTarget] = useState(props.note.target);
  return (
    <Stack>
      <Title order={2}>{props.targetLabel}</Title>
      <Text size="xs" c="dimmed">
        作成 {formatDateTime(props.note.createdAt, timezone)} / 更新{" "}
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
      {props.note.target.kind === "observation" && (
        <Stack gap="xs">
          <form
            method="get"
            action={routeUrl("/notes/[noteId]", { params: { noteId: props.note.id } })}
          >
            <Group align="end">
              <TextInput
                name="player"
                label="付け替え先の人物ID"
                defaultValue={playerId ?? ""}
                required
              />
              <Button type="submit" variant="default">
                同卓候補を確認
              </Button>
            </Group>
          </form>
          {playerId && playerId !== target.targetId && (
            <Button
              variant="light"
              onClick={() => {
                if (
                  !window.confirm(
                    "原文を残し、指定した人物に付け替えますか？同卓記録との関連は外します。",
                  )
                ) {
                  return;
                }
                setTarget({ kind: "observation", targetId: playerId, encounterId: null });
              }}
            >
              この人物に付け替える
            </Button>
          )}
        </Stack>
      )}
      <Group justify="space-between">
        <Anchor
          component={Link}
          href={routeUrl("/notes/[noteId]/history", { params: { noteId: props.note.id } })}
        >
          編集履歴
        </Anchor>
        <DeleteButton
          kind="note"
          id={props.note.id}
          version={version}
          onDeleted={async () => {
            await router.visit("/notes", { resolveOn: "data" });
          }}
        />
      </Group>
    </Stack>
  );
}
