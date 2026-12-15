import type { ButtonProps } from "@mantine/core";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useState } from "react";
import { actionErrorMessage } from "../lib/action-error";
import { attempt } from "../lib/attempt";
import type { TrashKind } from "../shared/types";
import { ActionButton } from "./ActionButton";

type DeleteButtonProps = Omit<ButtonProps, "children"> & {
  kind: TrashKind;
  id: string;
  version: number;
  /** 確認に出す文。既定は「削除しますか？ ごみ箱から元に戻せます。」 */
  confirmMessage?: string;
  /** 削除が確定した後の処理（一覧へ戻るなど）。Transition の中で呼ばれる。省略するといまの画面を更新する。 */
  onDeleted?: () => Promise<void> | void;
  children?: string;
};

/**
 * 論理削除のボタン。確認を挟んでから、どの画面からも `/trash?delete` を呼び、成功したらいまの画面を更新する。
 * 競合（409）などの失敗は確認の中に表示する。
 */
export function DeleteButton({
  kind,
  id,
  version,
  confirmMessage = "Delete this? You can restore it from the trash.",
  onDeleted,
  children = "Delete",
  ...props
}: DeleteButtonProps) {
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <Button variant="default" c="red" {...props} onClick={() => setOpened(true)}>
        {children}
      </Button>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Confirm delete" centered>
        <Stack gap="md">
          <Text size="sm">{confirmMessage}</Text>
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setOpened(false)}>
              Cancel
            </Button>
            <ActionButton
              color="red"
              action={async () => {
                const result = await attempt(() =>
                  action("/trash?delete", {
                    data: { kind, id, expectedVersion: version },
                  }),
                );
                if (!result.ok) {
                  setError(actionErrorMessage(result.error));
                  return;
                }
                setError(null);
                setOpened(false);
                // 削除は確定済み。画面の更新に失敗しても、開き直せば反映される。
                await attempt(async () =>
                  onDeleted ? onDeleted() : router.refresh({ resolveOn: "data" }),
                );
              }}
            >
              Delete
            </ActionButton>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
