import { Alert, Stack, Text, Title } from "@mantine/core";
import { useRouter, useShared } from "@void/react";
import { useState } from "react";
import { auth as authClient } from "../../lib/auth-client";
import { ActionButton } from "../ActionButton";

export function AccountSettings() {
  const { user } = useShared();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack gap="sm">
      <Title order={3}>アカウント</Title>
      <Text>名前：{user?.name}</Text>
      <Text>メール：{user?.email}</Text>
      {error && <Alert color="red">{error}</Alert>}
      <ActionButton
        variant="default"
        action={async () => {
          const result = await authClient.signOut();
          if (result.error) {
            setError("ログアウトできませんでした。もう一度お試しください。");
            return;
          }
          await router.visit("/login", { resolveOn: "data" });
        }}
      >
        ログアウト
      </ActionButton>
    </Stack>
  );
}
