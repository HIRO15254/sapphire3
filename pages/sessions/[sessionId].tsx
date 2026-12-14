import { Anchor, Button, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { Link, useRouter, useShared } from "@void/react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { DeleteButton } from "../../src/components/DeleteButton";
import { EncounterForm, SessionCorrection } from "../../src/components/sessions/SessionForms";
import { SessionPeriod } from "../../src/components/sessions/SessionPeriod";
import { playerLabel } from "../../src/lib/labels";
import { formatDateTime, formatDuration } from "../../src/shared/time";
import type { EncounterRow, SessionDetail } from "../../src/shared/types";
import type { Props } from "./[sessionId].server";

function EncounterCard({
  encounter,
  detail,
  timezone,
}: {
  encounter: EncounterRow;
  detail: SessionDetail;
  timezone: string;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Anchor
          component={Link}
          href={routeUrl("/players/[playerId]", { params: { playerId: encounter.playerId } })}
        >
          {playerLabel(encounter.playerName, encounter.clue)}
        </Anchor>
        <Text size="sm">
          {formatDateTime(encounter.joinedAt, timezone)} 〜{" "}
          {encounter.effectiveLeftAt === null
            ? "同卓中"
            : formatDateTime(encounter.effectiveLeftAt, timezone)}
        </Text>
        <Text size="sm">同卓時間：{formatDuration(encounter.durationMs)}</Text>
        {encounter.clue && <Text size="sm">手掛かり：{encounter.clue}</Text>}
        {encounter.notes.map((note) => (
          <Anchor
            key={note.id}
            component={Link}
            href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
          >
            {note.excerpt || "本文なし"}
          </Anchor>
        ))}
        <Group>
          <Button variant="default" onClick={() => setEditing(!editing)}>
            {editing ? "訂正を閉じる" : "訂正"}
          </Button>
          <DeleteButton kind="encounter" id={encounter.id} version={encounter.version} />
        </Group>
        {editing && (
          <EncounterForm
            detail={detail}
            encounter={encounter}
            timezone={timezone}
            onSaved={() => setEditing(false)}
          />
        )}
      </Stack>
    </Paper>
  );
}

export default function SessionPage(detail: Props) {
  const { timezone } = useShared();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const { session } = detail;
  return (
    <Stack>
      <Title order={2}>{session.venueName}</Title>
      <SessionPeriod session={session} timezone={timezone} asOf={detail.asOf} />
      <Group>
        <Button variant="default" onClick={() => setEditing(!editing)}>
          {editing ? "訂正を閉じる" : "セッションを訂正"}
        </Button>
        <DeleteButton
          kind="session"
          id={session.id}
          version={session.version}
          onDeleted={async () => {
            await router.visit(routeUrl("/sessions"), { resolveOn: "data" });
          }}
        />
      </Group>
      {editing && (
        <SessionCorrection detail={detail} timezone={timezone} onSaved={() => setEditing(false)} />
      )}
      <Title order={3}>同卓記録</Title>
      {detail.encounters.length === 0 && <Text c="dimmed">同卓記録はありません。</Text>}
      {detail.encounters.map((encounter) => (
        <EncounterCard
          key={encounter.id}
          encounter={encounter}
          detail={detail}
          timezone={timezone}
        />
      ))}
      <Button variant="default" onClick={() => setAdding(!adding)}>
        {adding ? "追加を閉じる" : "同卓記録を追加（入れ忘れ）"}
      </Button>
      {adding && (
        <EncounterForm detail={detail} timezone={timezone} onSaved={() => setAdding(false)} />
      )}
      <Title order={3}>セッションメモ</Title>
      <Button
        component={Link}
        href={routeUrl("/notes/new", { query: { kind: "session", targetId: session.id } })}
      >
        メモを書く
      </Button>
      {detail.notes.length === 0 && <Text c="dimmed">メモはありません。</Text>}
      {detail.notes.map((note) => (
        <Paper key={note.id} withBorder p="sm">
          <Stack gap="xs">
            <Anchor
              component={Link}
              href={routeUrl("/notes/[noteId]", { params: { noteId: note.id } })}
            >
              {note.excerpt || "本文なし"}
            </Anchor>
            <Text size="xs" c="dimmed">
              更新：{formatDateTime(note.updatedAt, timezone)}
            </Text>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
