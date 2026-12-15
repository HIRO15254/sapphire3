import { Badge, EmptyState, Group, Stack } from "@mantine/core";
import { useShared } from "@void/react";
import { IconHistory } from "@tabler/icons-react";
import { routeUrl } from "void/routes";
import { MoreLink } from "../../src/components/MoreLink";
import { PageHeader } from "../../src/components/PageHeader";
import { RowLink, RowList } from "../../src/components/RowList";
import { SessionPeriod } from "../../src/components/sessions/SessionPeriod";
import type { Props } from "./index.server";

export default function SessionsPage({ sessions }: Props) {
  const { timezone } = useShared();
  return (
    <Stack gap="md">
      <PageHeader title="Session history" />
      {sessions.items.length === 0 ? (
        <EmptyState
          icon={<IconHistory />}
          title="No sessions yet"
          description="Start a session from Home and it will show up here."
        />
      ) : (
        <RowList>
          {sessions.items.map((session) => (
            <RowLink
              key={session.id}
              href={routeUrl("/sessions/[sessionId]", { params: { sessionId: session.id } })}
              label={
                <Group component="span" gap="xs" wrap="nowrap">
                  {session.venueName}
                  {session.endedAt === null && (
                    <Badge variant="dot" color="green" size="sm">
                      In progress
                    </Badge>
                  )}
                </Group>
              }
              description={<SessionPeriod session={session} timezone={timezone} />}
            />
          ))}
        </RowList>
      )}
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
