import type { ButtonProps } from "@mantine/core";
import { Stack, Text } from "@mantine/core";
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
  /** 確認に出す文。既定は「削除しますか？（ごみ箱から元に戻せます）」 */
  confirmMessage?: string;
  /** 削除が確定した後の処理（一覧へ戻るなど）。Transition の中で呼ばれる。省略するといまの画面を更新する。 */
  onDeleted?: () => Promise<void> | void;
  children?: string;
};

/**
 * 論理削除のボタン。どの画面からも `/trash?delete` を呼び、成功したらいまの画面を更新する。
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
  const router = useRouter();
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
          // 削除は確定済み。画面の更新に失敗しても、開き直せば反映される。
          await attempt(async () =>
            onDeleted ? onDeleted() : router.refresh({ resolveOn: "data" }),
          );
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
