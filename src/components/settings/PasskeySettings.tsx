import { Alert, Group, Text } from "@mantine/core";
import { IconKey, IconPlus } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { auth as authClient } from "../../lib/auth-client";
import { ActionButton } from "../ActionButton";
import { RowList } from "../RowList";
import { Section } from "../Section";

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
    <Section
      title="Passkeys"
      action={
        <ActionButton
          variant="default"
          size="sm"
          leftSection={<IconPlus size={16} />}
          action={async () => {
            const result = await authClient.passkey.addPasskey();
            setError(
              result?.error
                ? "Couldn't add the passkey. Follow your device's prompts and try again."
                : null,
            );
            await load();
          }}
        >
          Add
        </ActionButton>
      }
    >
      {listError && <Alert color="red">Couldn&apos;t load your passkeys.</Alert>}
      {error && <Alert color="red">{error}</Alert>}
      {isPending ? (
        <Text size="sm">Loading…</Text>
      ) : (
        passkeys?.length === 0 && (
          <Text size="sm">No passkeys yet. Add one to sign in without a password.</Text>
        )
      )}
      {passkeys && passkeys.length > 0 && (
        <RowList>
          {passkeys.map((passkey) => (
            <Group key={passkey.id} justify="space-between" wrap="nowrap" gap="sm" px="md" py="xs">
              <Group gap="sm" wrap="nowrap" miw={0}>
                <IconKey size={18} aria-hidden />
                <Text lineClamp={1}>{passkey.name || "Passkey"}</Text>
              </Group>
              <ActionButton
                variant="default"
                size="sm"
                c="red"
                action={async () => {
                  if (!window.confirm("Delete this passkey?")) {
                    return;
                  }
                  const result = await authClient.passkey.deletePasskey({ id: passkey.id });
                  setError(result.error ? "Couldn't delete the passkey. Please try again." : null);
                  await load();
                }}
              >
                Delete
              </ActionButton>
            </Group>
          ))}
        </RowList>
      )}
    </Section>
  );
}
