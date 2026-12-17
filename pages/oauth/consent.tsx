import { Alert, Group, List, Paper, Stack, Text, Title } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useState } from "react";
import { ActionButton } from "../../src/components/ActionButton";
import { auth } from "../../src/lib/auth-client";
import { NETWORK_ERROR } from "../../src/lib/attempt";
import { SCOPE_LABELS } from "../../src/shared/oauth";
import type { Props } from "./consent.server";

/**
 * 外部のアプリ（claude.ai、Claude Code など）に本人の記録へのアクセスを許すかを決める画面。
 * Approve / Deny の応答で認証クライアントがアプリの戻り先へ移る。
 */
export default function ConsentPage({
  clientName,
  clientUri,
  redirectHost,
  loopback,
  scopes,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const name = clientName ?? "An unnamed app";

  async function decide(accept: boolean) {
    setError(null);
    try {
      const result = await auth.oauth2.consent({ accept });
      if (result.error) {
        setError(result.error.message ?? "Couldn't send your answer. Connect again from the app.");
      }
    } catch {
      setError(NETWORK_ERROR);
    }
  }

  return (
    <Stack gap="lg" maw={420} mx="auto" pt="xl">
      <Paper withBorder p="lg">
        <Stack gap="md">
          <Title order={1} size="h3">
            Connect {name}?
          </Title>
          <Text size="sm">
            {name} wants to use your sapphire3 records. After approving, you return to{" "}
            <Text span fw={600}>
              {redirectHost}
            </Text>
            .
          </Text>
          {clientUri && (
            <Text size="sm" c="dimmed">
              {clientUri}
            </Text>
          )}
          {loopback && (
            <Alert color="yellow" icon={<IconAlertTriangle size={18} />}>
              This app runs on your own computer. Approve only if you just started connecting it,
              for example from Claude Code.
            </Alert>
          )}
          <div>
            <Text fw={500} size="sm" mb={4}>
              It will be able to:
            </Text>
            <List size="sm" spacing={4}>
              {scopes.map((scope) => (
                <List.Item key={scope}>{SCOPE_LABELS.get(scope) ?? scope}</List.Item>
              ))}
            </List>
          </div>
          <Text size="sm" c="dimmed">
            You can revoke access any time in Settings → Connected apps.
          </Text>
          {error && <Alert color="red">{error}</Alert>}
          <Group grow>
            <ActionButton variant="default" action={() => decide(false)}>
              Deny
            </ActionButton>
            <ActionButton action={() => decide(true)}>Approve</ActionButton>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  );
}
