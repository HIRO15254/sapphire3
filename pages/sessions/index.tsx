import { Anchor, Paper, Stack, Text, Title } from "@mantine/core";
import { Link, useShared } from "@void/react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { SessionPeriod } from "../../src/components/sessions/SessionPeriod";
import type { Props } from "./index.server";

export default function SessionsPage({ sessions }: Props) {
  const { timezone } = useShared();
  return (
    <Stack>
      <Title order={2}>セッション履歴</Title>
      {sessions.items.length === 0 && <Text c="dimmed">セッションはありません。</Text>}
      {sessions.items.map((session) => (
        <Paper key={session.id} withBorder p="md">
          <Stack gap="xs">
            <Anchor
              component={Link}
              href={routeUrl("/sessions/[sessionId]", { params: { sessionId: session.id } })}
            >
              {session.venueName}
            </Anchor>
            <SessionPeriod session={session} timezone={timezone} />
          </Stack>
        </Paper>
      ))}
      <MoreLink
        href={
          sessions.nextCursor
            ? routeUrl("/sessions", { query: { cursor: sessions.nextCursor } })
            : null
        }
      />
    </Stack>
  );
}
