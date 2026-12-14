import { Alert, Group, Stack, Text, Title } from "@mantine/core";
import { useEffect, useState } from "react";
import { auth as authClient } from "../../lib/auth-client";
import { ActionButton } from "../ActionButton";

export function PasskeySettings() {
  const [list, setList] = useState<{
    passkeys: Array<{ id: string; name?: string | null }> | null;
    pending: boolean;
    failed: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // void の認証クライアントは React hook ではなく atom を返す。購読はマウント後だけ行う。
  useEffect(
    () =>
      authClient.useListPasskeys.subscribe((value) => {
        setList({ passkeys: value.data, pending: value.isPending, failed: !!value.error });
      }),
    [],
  );
  const passkeys = list?.passkeys;
  const isPending = !list || list.pending;
  const listError = list?.failed;

  return (
    <Stack gap="sm">
      <Title order={3}>パスキー</Title>
      {listError && <Alert color="red">パスキーの一覧を取得できませんでした。</Alert>}
      {error && <Alert color="red">{error}</Alert>}
      {isPending ? (
        <Text c="dimmed">読み込み中…</Text>
      ) : (
        passkeys?.length === 0 && <Text c="dimmed">登録済みのパスキーはありません。</Text>
      )}
      {passkeys?.map((passkey) => (
        <Group key={passkey.id} justify="space-between">
          <Text>{passkey.name || "パスキー"}</Text>
          <ActionButton
            color="red"
            variant="subtle"
            action={async () => {
              if (!window.confirm("このパスキーを削除しますか？")) {
                return;
              }
              const result = await authClient.passkey.deletePasskey({ id: passkey.id });
              setError(
                result.error ? "パスキーを削除できませんでした。もう一度お試しください。" : null,
              );
            }}
          >
            削除
          </ActionButton>
        </Group>
      ))}
      <ActionButton
        variant="default"
        action={async () => {
          const result = await authClient.passkey.addPasskey();
          setError(
            result?.error
              ? "パスキーを追加できませんでした。端末の案内を確認してもう一度お試しください。"
              : null,
          );
        }}
      >
        パスキーを追加
      </ActionButton>
    </Stack>
  );
}
