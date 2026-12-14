import type { ButtonProps } from "@mantine/core";
import { Stack, Text } from "@mantine/core";
import { action } from "@void/react";
import { useState } from "react";
import { actionErrorMessage } from "../lib/action-error";
import type { TrashKind } from "../shared/types";
import { ActionButton } from "./ActionButton";

type DeleteButtonProps = Omit<ButtonProps, "children"> & {
  kind: TrashKind;
  id: string;
  version: number;
  /** 確認に出す文。既定は「削除しますか？（ごみ箱から元に戻せます）」 */
  confirmMessage?: string;
  /** 削除が確定した後の処理（一覧へ戻るなど）。Transition の中で呼ばれる。 */
  onDeleted?: () => Promise<void> | void;
  children?: string;
};

/**
 * 論理削除のボタン。どの画面からも `/trash?delete` を呼び、成功するといまの画面の loader が再実行される。
 * 競合（409）などの失敗はボタンの下に表示する。
 */
export function DeleteButton({
  kind,
  id,
  version,
  confirmMessage = "削除しますか？（ごみ箱から元に戻せます）",
  onDeleted,
  children = "削除",
  ...props
}: DeleteButtonProps) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack gap={4}>
      <ActionButton
        color="red"
        variant="subtle"
        {...props}
        action={async () => {
          if (!window.confirm(confirmMessage)) {
            return;
          }
          const result = await action("/trash?delete", {
            data: { kind, id, expectedVersion: version },
          });
          if (!result.ok) {
            setError(actionErrorMessage(result.error));
            return;
          }
          setError(null);
          await onDeleted?.();
        }}
      >
        {children}
      </ActionButton>
      {error && (
        <Text c="red" size="sm">
          {error}
        </Text>
      )}
    </Stack>
  );
}
