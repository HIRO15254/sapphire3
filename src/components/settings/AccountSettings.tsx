import { Alert, Group, Text } from "@mantine/core";
import { useRouter, useShared } from "@void/react";
import { IconLogout } from "@tabler/icons-react";
import { useState } from "react";
import { auth as authClient } from "../../lib/auth-client";
import { ActionButton } from "../ActionButton";
import { RowList } from "../RowList";
import { Section } from "../Section";

export function AccountSettings() {
  const { user } = useShared();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <Section title="Account">
      <RowList>
        <Group justify="space-between" wrap="nowrap" gap="md" px="md" py="sm">
          <Text size="sm" flex="none">
            Name
          </Text>
          <Text truncate miw={0}>
            {user?.name}
          </Text>
        </Group>
        <Group justify="space-between" wrap="nowrap" gap="md" px="md" py="sm">
          <Text size="sm" flex="none">
            Email
          </Text>
          <Text truncate miw={0}>
            {user?.email}
          </Text>
        </Group>
      </RowList>
      {error && <Alert color="red">{error}</Alert>}
      <ActionButton
        variant="default"
        fullWidth
        leftSection={<IconLogout size={18} />}
        action={async () => {
          const result = await authClient.signOut();
          if (result.error) {
            setError("Couldn't sign out. Please try again.");
            return;
          }
          await router.visit("/login", { resolveOn: "data" });
        }}
      >
        Sign out
      </ActionButton>
    </Section>
  );
}
