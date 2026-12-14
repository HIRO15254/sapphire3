import type { ButtonProps } from "@mantine/core";
import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

type SubmitButtonProps = ButtonProps & { children: ReactNode };

/**
 * フォームの送信ボタン。送信中は自動で loading になる。
 *
 * React 19 の useFormStatus を使うので、Void の <Form> の中でも、
 * `<form action={...}>`（React のフォームアクション）の中でも同じように使える。
 */
export function SubmitButton({ children, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" loading={pending} {...props}>
      {children}
    </Button>
  );
}
