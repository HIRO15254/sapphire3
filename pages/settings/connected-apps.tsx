import { Alert, Badge, EmptyState, Group, Paper, Stack, Text } from "@mantine/core";
import { action, useShared } from "@void/react";
import { IconPlugConnected } from "@tabler/icons-react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { ActionButton } from "../../src/components/ActionButton";
import { PageHeader } from "../../src/components/PageHeader";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { SCOPE_LABELS } from "../../src/shared/oauth";
import { formatDateTime } from "../../src/shared/time";
import type { Props } from "./connected-apps.server";

/** MCP で承認したアプリ（claude.ai、Claude Code など）。取り消すと、そのアプリはもう一度承認するまで使えない。 */
export default function ConnectedAppsPage({ apps }: Props) {
  const { timezone } = useShared();
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack gap="lg">
      <PageHeader title="Connected apps" back={routeUrl("/settings")} />
      {error && <Alert color="red">{error}</Alert>}
      {apps.length === 0 && (
        <EmptyState
          icon={<IconPlugConnected />}
          title="No connected apps"
          description="Apps you approve to use your records over MCP, such as Claude, appear here."
        />
      )}
      {apps.map((app) => (
        <Paper key={app.clientId} withBorder p="md">
          <Stack gap="sm">
            <Group justify="space-between" wrap="nowrap" gap="sm">
              <Text fw={600} lineClamp={1}>
                {app.name ?? "Unnamed app"}
              </Text>
              <Text size="sm" c="dimmed" flex="none">
                {formatDateTime(app.approvedAt, timezone)}
              </Text>
            </Group>
            <Group gap={6}>
              {app.scopes.map((scope) => (
                <Badge
                  key={scope}
                  variant="light"
                  color="gray"
                  size="sm"
                  title={SCOPE_LABELS.get(scope)}
                >
                  {scope}
                </Badge>
              ))}
            </Group>
            <Group>
              <ActionButton
                variant="default"
                size="sm"
                c="red"
                action={async () => {
                  if (!window.confirm(`Revoke access for ${app.name ?? "this app"}?`)) {
                    return;
                  }
                  setError(null);
                  const result = await attempt(() =>
                    action("/settings/connected-apps?revoke", { data: { clientId: app.clientId } }),
                  );
                  if (!result.ok) {
                    setError(actionErrorMessage(result.error));
                  }
                }}
              >
                Revoke
              </ActionButton>
            </Group>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
