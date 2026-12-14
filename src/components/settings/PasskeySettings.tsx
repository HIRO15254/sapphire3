import { Alert, Group, Stack, Text, Title } from "@mantine/core";
import { useEffect, useState } from "react";
import { auth as authClient } from "../../lib/auth-client";
import { ActionButton } from "../ActionButton";

export function PasskeySettings() {
  // null は読み込み中。一覧はブラウザからだけ取得できるので、マウント後に読む。
  const [passkeys, setPasskeys] = useState<Array<{ id: string; name?: string | null }> | null>(
    null,
  );
  const [listError, setListError] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const result = await authClient.passkey.listUserPasskeys();
    setListError(!!result.error);
    setPasskeys(result.data ?? []);
  }
  useEffect(() => {
    let active = true;
    void authClient.passkey.listUserPasskeys().then((result) => {
      if (active) {
        setListError(!!result.error);
        setPasskeys(result.data ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const isPending = passkeys === null;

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
              await load();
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
          await load();
        }}
      >
        パスキーを追加
      </ActionButton>
    </Stack>
  );
}
