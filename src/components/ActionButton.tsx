import type { ButtonProps } from "@mantine/core";
import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { useTransition } from "react";

type ActionButtonProps = Omit<ButtonProps, "loading"> & {
  /** クリックで実行する非同期処理。Transition の中で実行される。 */
  action: () => Promise<void>;
  children: ReactNode;
};

/**
 * フォームを使わずにサーバーと通信するボタン（削除・ログアウトなど）用。
 *
 * Mantine の Button は React 19 の「action prop」パターンにまだ対応していないため、
 * useTransition で包んで、処理中は自動で loading を表示する。
 * フォームの送信には SubmitButton を使うこと（こちらは不要）。
 */
export function ActionButton({ action, children, ...props }: ActionButtonProps) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      {...props}
      loading={isPending}
      onClick={() => {
        startTransition(async () => {
          await action();
        });
      }}
    >
      {children}
    </Button>
  );
}
